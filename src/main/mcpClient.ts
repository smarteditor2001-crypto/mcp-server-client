/**
 * MCP Client — communicates with an MCP server over stdio using JSON-RPC.
 *
 * Spawns the server as a child process and handles the MCP protocol:
 *   - initialize handshake
 *   - tools/list, tools/call
 *   - resources/list, resources/read
 *   - prompts/list, prompts/get
 *   - logging (stdout/stderr capture)
 */

import { spawn, type ChildProcess } from "node:child_process";
import { createInterface } from "node:readline";
import { EventEmitter } from "node:events";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface McpServerConfig {
  command: string;
  args: string[];
  cwd: string;
  env?: Record<string, string>;
}

export interface McpTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface McpResource {
  uri: string;
  name: string;
  description?: string;
  mimeType?: string;
}

export interface McpResourceTemplate {
  uriTemplate: string;
  name: string;
  description?: string;
  mimeType?: string;
}

export interface McpPrompt {
  name: string;
  description?: string;
  arguments?: { name: string; description?: string; required?: boolean }[];
}

export interface McpResourceContent {
  uri: string;
  mimeType?: string;
  text?: string;
}

interface JsonRpcRequest {
  jsonrpc: "2.0";
  id: number;
  method: string;
  params?: unknown;
}

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: number;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

interface JsonRpcNotification {
  jsonrpc: "2.0";
  method: string;
  params?: unknown;
}

type JsonRpcMessage = JsonRpcRequest | JsonRpcResponse | JsonRpcNotification;

// ---------------------------------------------------------------------------
// MCP Client
// ---------------------------------------------------------------------------

export class McpStdioClient extends EventEmitter {
  private process: ChildProcess | null = null;
  private requestId = 1;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  private rl: ReturnType<typeof createInterface> | null = null;
  private buffer = "";
  private initialized = false;
  private serverCapabilities: Record<string, unknown> | null = null;
  private serverInfo: Record<string, unknown> | null = null;
  private config: McpServerConfig | null = null;

  // Log storage
  logs: { timestamp: number; level: string; message: string }[] = [];
  private maxLogs = 5000;

  get isRunning(): boolean {
    return this.process !== null && this.process.exitCode === null;
  }

  get isInitialized(): boolean {
    return this.initialized;
  }

  get capabilities(): Record<string, unknown> | null {
    return this.serverCapabilities;
  }

  get info(): Record<string, unknown> | null {
    return this.serverInfo;
  }

  // ---- Lifecycle ---------------------------------------------------------

  async start(config: McpServerConfig): Promise<void> {
    if (this.process) {
      await this.stop();
    }

    this.config = config;
    this.addLog("info", `Starting MCP server: ${config.command} ${config.args.join(" ")} (cwd: ${config.cwd})`);

    return new Promise((resolve, reject) => {
      try {
        const proc = spawn(config.command, config.args, {
          cwd: config.cwd,
          env: { ...process.env, ...config.env },
          stdio: ["pipe", "pipe", "pipe"],
          shell: false,
        });

        this.process = proc;

        // Capture stdout (JSON-RPC messages)
        this.rl = createInterface({ input: proc.stdout! });
        this.rl.on("line", (line: string) => {
          this.handleMessage(line.trim());
        });

        let stderrBuffer = "";

        // Capture stderr (server logs) — also buffer for error reporting
        proc.stderr!.on("data", (data: Buffer) => {
          const text = data.toString("utf-8");
          stderrBuffer += text;
          this.addLog("stderr", text);
          this.emit("stderr", text);
        });

        proc.on("error", (err) => {
          this.addLog("error", `Failed to start MCP server: ${err.message}`);
          this.cleanup();
          reject(new Error(`Failed to start server: ${err.message}`));
        });

        proc.on("exit", (code, signal) => {
          this.addLog("info", `Server exited (code: ${code}, signal: ${signal})`);
          this.emit("exit", { code, signal });
          this.cleanup();
        });

        // Wait for process to start -- resolve on first stdout data or within 5s
        let started = false;
        this.rl?.on("line", () => {
          if (!started) { started = true; resolve(); }
        });

        // Use close event for failure detection (fires after all I/O is flushed)
        // This ensures stderr data is captured before rejecting
        proc.on("close", (code: number | null) => {
          if (!started) {
            started = true;
            const stderrLog = stderrBuffer.trim();
            const reason = stderrLog
              ? `Server exited immediately: ${stderrLog.slice(0, 500)}`
              : "Server process exited immediately";
            this.addLog("error", reason);
            reject(new Error(reason));
          }
        });

        // Fallback: resolve after 5s even without stdout (some servers are quiet)
        setTimeout(() => {
          if (!started && proc.exitCode === null) {
            started = true;
            resolve();
          }
        }, 5000);

        // Safety timeout: 30s regardless
        setTimeout(() => {
          if (!started) {
            started = true;
            if (proc.exitCode === null) resolve();
          }
        }, 30000);
      } catch (err) {
        reject(err);
      }
    });
  }

  async stop(): Promise<void> {
    if (!this.process) return;

    return new Promise((resolve) => {
      const proc = this.process!;

      const timeout = setTimeout(() => {
        proc.kill("SIGKILL");
        this.cleanup();
        resolve();
      }, 5000);

      proc.on("exit", () => {
        clearTimeout(timeout);
        this.cleanup();
        resolve();
      });

      // Send SIGTERM first
      proc.kill("SIGTERM");
    });
  }

  private cleanup(): void {
    if (this.rl) {
      this.rl.close();
      this.rl = null;
    }
    this.process = null;
    this.initialized = false;
    this.serverCapabilities = null;
    this.serverInfo = null;

    // Reject all pending requests
    for (const [id, { reject }] of this.pending) {
      reject(new Error("Server disconnected"));
    }
    this.pending.clear();
  }

  // ---- JSON-RPC Communication -------------------------------------------

  private handleMessage(line: string): void {
    if (!line) return;
    this.buffer += line;

    // Handle possibly concatenated JSON objects (defensive — protocol should be 1 msg/line)
    let processed = false;
    while (true) {
      let parsed: JsonRpcMessage | null = null;
      try {
        parsed = JSON.parse(this.buffer) as JsonRpcMessage;
      } catch {
        // Incomplete JSON — wait for more data
        break;
      }

      if (!parsed) break;

      // Track where this JSON object ends, so remaining buffer can be preserved
      const rawMatch = this.buffer.match(/^\{[\s\S]*?\}(?=\{|$)/);
      this.buffer = rawMatch ? this.buffer.slice(rawMatch[0].length) : "";
      processed = true;

    // Handle response
    if ("id" in parsed && parsed.id !== undefined && "result" in parsed) {
      const resp = parsed as JsonRpcResponse;
      const pending = this.pending.get(resp.id as number);
      if (pending) {
        this.pending.delete(resp.id as number);
        pending.resolve(resp.result);
      }
      return;
    }

    // Handle error response
    if ("id" in parsed && parsed.id !== undefined && "error" in parsed) {
      const resp = parsed as JsonRpcResponse;
      const pending = this.pending.get(resp.id as number);
      if (pending) {
        this.pending.delete(resp.id as number);
        pending.reject(new Error(resp.error?.message ?? "Unknown error"));
      }
      return;
    }

    // Handle notification (method without id)
    if ("method" in parsed && typeof parsed.method === "string" && !("id" in parsed)) {
      const notif = parsed as JsonRpcNotification;
      if (notif.method === "logging/message") {
        const params = notif.params as { level?: string; data?: string } | undefined;
        if (params?.level) {
          this.addLog(params.level, params.data ?? "");
        }
      }
      this.emit("notification", notif);
      return;
    }
  }
  }

  private async sendRequest(method: string, params?: unknown): Promise<unknown> {
    return new Promise((resolve, reject) => {
      if (!this.process || !this.process.stdin) {
        reject(new Error("Server not running"));
        return;
      }

      const id = this.requestId++;
      const request: JsonRpcRequest = {
        jsonrpc: "2.0",
        id,
        method,
        params,
      };

      this.pending.set(id, { resolve, reject });

      // Timeout after 30 seconds
      const timeout = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`Request timed out: ${method}`));
        }
      }, 30_000);

      const origReject = reject;
      const wrapped = this.pending.get(id)!;
      const origResolve = wrapped.resolve;
      wrapped.resolve = (v: unknown) => {
        clearTimeout(timeout);
        origResolve(v);
      };
      wrapped.reject = (e: Error) => {
        clearTimeout(timeout);
        origReject(e);
      };

      try {
        this.process.stdin.write(JSON.stringify(request) + "\n");
      } catch (err) {
        clearTimeout(timeout);
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  private addLog(level: string, message: string): void {
    this.logs.push({ timestamp: Date.now(), level, message });
    if (this.logs.length > this.maxLogs) {
      this.logs = this.logs.slice(-this.maxLogs);
    }
    this.emit("log", { timestamp: Date.now(), level, message });
  }

  private formatLogPayload(payload: unknown): string {
    try {
      const text = typeof payload === "string" ? payload : JSON.stringify(payload);
      return text.length > 4000 ? `${text.slice(0, 4000)}…` : text;
    } catch {
      return String(payload);
    }
  }

  // ---- MCP Protocol Methods ---------------------------------------------

  async initialize(): Promise<void> {
    this.addLog("info", "Initializing MCP session");
    const result = (await this.sendRequest("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {
        tools: {},
        resources: {},
        prompts: {},
        logging: {},
      },
      clientInfo: {
        name: "mcp-workbench",
        version: "1.0.0",
      },
    })) as Record<string, unknown>;

    this.serverCapabilities = result?.capabilities as Record<string, unknown> ?? null;
    this.serverInfo = result?.serverInfo as Record<string, unknown> ?? null;
    this.initialized = true;
    this.addLog("info", `MCP server initialized: ${this.formatLogPayload({ serverInfo: this.serverInfo, capabilities: this.serverCapabilities })}`);

    // Send initialized notification
    await this.sendNotification("notifications/initialized");
  }

  private async sendNotification(method: string, params?: unknown): Promise<void> {
    if (!this.process?.stdin) return;
    const notif: JsonRpcNotification = {
      jsonrpc: "2.0",
      method,
      params,
    };
    try {
      this.process.stdin.write(JSON.stringify(notif) + "\n");
    } catch {
      // Ignore notification send errors
    }
  }

  // ---- Tools ------------------------------------------------------------

  async listTools(): Promise<McpTool[]> {
    this.addLog("info", "tools/list request");
    const result = (await this.sendRequest("tools/list")) as { tools?: McpTool[] };
    const tools = result?.tools ?? [];
    this.addLog("info", `tools/list response: ${tools.length} tool(s)`);
    return tools;
  }

  async callTool(name: string, args?: Record<string, unknown>): Promise<unknown> {
    const params = { name, arguments: args ?? {} };
    this.addLog("info", `tools/call request: ${this.formatLogPayload(params)}`);
    try {
      const result = await this.sendRequest("tools/call", params);
      this.addLog("info", `tools/call response (${name}): ${this.formatLogPayload(result)}`);
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.addLog("error", `tools/call error (${name}): ${message}`);
      throw err;
    }
  }

  // ---- Resources --------------------------------------------------------

  async listResources(): Promise<McpResource[]> {
    const result = (await this.sendRequest("resources/list")) as { resources?: McpResource[] };
    return result?.resources ?? [];
  }

  async listResourceTemplates(): Promise<McpResourceTemplate[]> {
    const result = (await this.sendRequest("resources/templates/list")) as {
      resourceTemplates?: McpResourceTemplate[];
    };
    return result?.resourceTemplates ?? [];
  }

  async readResource(uri: string): Promise<McpResourceContent[]> {
    const result = (await this.sendRequest("resources/read", { uri })) as {
      contents?: McpResourceContent[];
    };
    return result?.contents ?? [];
  }

  // ---- Prompts ----------------------------------------------------------

  async listPrompts(): Promise<McpPrompt[]> {
    const result = (await this.sendRequest("prompts/list")) as { prompts?: McpPrompt[] };
    return result?.prompts ?? [];
  }

  async getPrompt(name: string, args?: Record<string, string>): Promise<unknown> {
    return this.sendRequest("prompts/get", { name, arguments: args });
  }

  // ---- Logs -------------------------------------------------------------

  getLogs(): { timestamp: number; level: string; message: string }[] {
    return [...this.logs];
  }

  clearLogs(): void {
    this.logs = [];
    this.emit("logsCleared");
  }
}

// Singleton instance
let clientInstance: McpStdioClient | null = null;

export function getClient(): McpStdioClient {
  if (!clientInstance) {
    clientInstance = new McpStdioClient();
  }
  return clientInstance;
}

// ===== HTTP MCP Client =====

/**
 * MCP HTTP Client — communicates with an MCP server over HTTP using JSON-RPC.
 *
 * Supports:
 *   - Streamable HTTP transport (POST /mcp)
 *
 * Environment:
 *   - Uses Node.js built-in fetch (Node 18+)
 *   - Implements URL validation, timeouts, and safe error handling
 */

export interface McpHttpConfig {
  baseUrl: string;
  timeout?: number;
}

/** Validate an HTTP endpoint URL — only http/https allowed, no file:// or data: URLs. */
export function isValidMcpHttpUrl(url: string): { valid: boolean; error?: string } {
  if (typeof url !== "string" || url.length === 0) {
    return { valid: false, error: "URL must be a non-empty string" };
  }
  if (url.length > 2000) {
    return { valid: false, error: "URL too long" };
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { valid: false, error: "Invalid URL format" };
  }

  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== "http:" && protocol !== "https:") {
    return { valid: false, error: `Unsupported protocol: ${protocol}. Only http and https are allowed.` };
  }

  // Block empty hostnames and IP-literal hostnames that aren't well-formed
  if (!parsed.hostname || parsed.hostname.length === 0) {
    return { valid: false, error: "URL must have a hostname" };
  }

  return { valid: true };
}

export class McpHttpClient extends EventEmitter {
  private config: McpHttpConfig | null = null;
  private requestId = 1;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  private initialized = false;
  private serverCapabilities: Record<string, unknown> | null = null;
  private serverInfo: Record<string, unknown> | null = null;
  private sessionId: string | null = null;
  private abortController: AbortController | null = null;
  private sseReader: ReadableStreamDefaultReader<string> | null = null;

  // Log storage
  logs: { timestamp: number; level: string; message: string }[] = [];
  private maxLogs = 5000;

  get isRunning(): boolean {
    return this.config !== null;
  }

  get isInitialized(): boolean {
    return this.initialized;
  }

  get capabilities(): Record<string, unknown> | null {
    return this.serverCapabilities;
  }

  get info(): Record<string, unknown> | null {
    return this.serverInfo;
  }

  private addLog(level: string, message: string): void {
    this.logs.push({ timestamp: Date.now(), level, message });
    if (this.logs.length > this.maxLogs) {
      this.logs = this.logs.slice(-this.maxLogs);
    }
    this.emit("log", { timestamp: Date.now(), level, message });
  }

  private formatLogPayload(payload: unknown): string {
    try {
      const text = typeof payload === "string" ? payload : JSON.stringify(payload);
      return text.length > 4000 ? `${text.slice(0, 4000)}…` : text;
    } catch {
      return String(payload);
    }
  }

  // ---- Lifecycle ---------------------------------------------------------

  async start(httpConfig: McpHttpConfig): Promise<void> {
    if (this.config) {
      await this.stop();
    }

    // Validate URL
    const validation = isValidMcpHttpUrl(httpConfig.baseUrl);
    if (!validation.valid) {
      throw new Error(`Invalid MCP HTTP URL: ${validation.error}`);
    }

    this.config = httpConfig;
    this.initialized = false;
    this.serverCapabilities = null;
    this.serverInfo = null;
    this.sessionId = null;

    this.addLog("info", `HTTP client configured for ${httpConfig.baseUrl}`);
    this.emit("stderr", `[HTTP] Configured for ${httpConfig.baseUrl}\n`);
  }

  async stop(): Promise<void> {
    // Abort any in-flight request
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }

    // Close SSE reader
    if (this.sseReader) {
      try { await this.sseReader.cancel(); } catch { /* ignore */ }
      this.sseReader = null;
    }

    // Reject all pending requests
    for (const [id, { reject }] of this.pending) {
      reject(new Error("Server disconnected"));
    }
    this.pending.clear();

    this.config = null;
    this.initialized = false;
    this.serverCapabilities = null;
    this.serverInfo = null;
    this.sessionId = null;

    this.addLog("info", "HTTP client stopped");
  }

  // ---- JSON-RPC Communication -------------------------------------------

  private async sendRequest(method: string, params?: unknown): Promise<unknown> {
    if (!this.config) {
      throw new Error("HTTP client not configured. Call start() first.");
    }

    const config = this.config;

    return new Promise((resolve, reject) => {
      const id = this.requestId++;
      const request: JsonRpcRequest = {
        jsonrpc: "2.0",
        id,
        method,
        params,
      };

      this.pending.set(id, { resolve, reject });

      const timeoutMs = config.timeout ?? 30_000;
      const timeout = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`Request timed out after ${timeoutMs}ms: ${method}`));
        }
      }, timeoutMs);

      // Wrap resolve/reject to clear timeout
      const entry = this.pending.get(id)!;
      const origResolve = entry.resolve;
      const origReject = entry.reject;
      entry.resolve = (v: unknown) => { clearTimeout(timeout); origResolve(v); };
      entry.reject = (e: Error) => { clearTimeout(timeout); origReject(e); };

      // Make HTTP request
      const controller = new AbortController();
      this.abortController = controller;

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "Accept": "application/json",
      };
      if (this.sessionId) {
        headers["mcp-session-id"] = this.sessionId;
      }

      const url = config.baseUrl.replace(/\/+$/, "");

      fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(request),
        signal: controller.signal,
      })
        .then(async (response) => {
          // Capture session ID from response header
          const respSessionId = response.headers.get("mcp-session-id");
          if (respSessionId) {
            this.sessionId = respSessionId;
          }

          if (!response.ok) {
            const body = await response.text().catch(() => "");
            throw new Error(`HTTP ${response.status}: ${body.slice(0, 200)}`);
          }

          const contentType = response.headers.get("content-type") || "";
          if (contentType.includes("text/event-stream")) {
            // SSE response — handle streaming
            this.handleSseResponse(response, id);
          } else {
            // JSON response
            const data = await response.json() as JsonRpcResponse;
            this.handleHttpResponse(data);
          }
        })
        .catch((err) => {
          if (err.name === "AbortError") return;
          const pending = this.pending.get(id);
          if (pending) {
            this.pending.delete(id);
            pending.reject(err);
          }
        });
    });
  }

  private handleHttpResponse(resp: JsonRpcResponse): void {
    if (resp.id !== undefined && resp.id !== null) {
      const pending = this.pending.get(resp.id as number);
      if (pending) {
        this.pending.delete(resp.id as number);
        if (resp.error) {
          pending.reject(new Error(resp.error.message));
        } else {
          pending.resolve(resp.result);
        }
      }
    }
  }

  private async handleSseResponse(response: Response, requestId: number): Promise<void> {
    const reader = response.body?.getReader();
    if (!reader) return;

    this.sseReader = reader as unknown as ReadableStreamDefaultReader<string>;
    const decoder = new TextDecoder();
    let buffer = "";

    try {
      while (true) {
        const { done, value } = await reader.read().catch(() => ({ done: true, value: undefined }));
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            const data = line.slice(6).trim();
            if (!data) continue;
            try {
              const parsed = JSON.parse(data) as JsonRpcResponse;
              this.handleHttpResponse(parsed);
            } catch {
              // Skip non-JSON SSE data
            }
          }
        }
      }
    } catch (err) {
      if ((err as Error)?.name === "AbortError") return;
      // Stream ended or error
    }
  }

  // ---- MCP Protocol Methods ---------------------------------------------

  async initialize(): Promise<void> {
    this.addLog("info", "Initializing MCP HTTP session");
    const result = (await this.sendRequest("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {
        tools: {},
        resources: {},
        prompts: {},
        logging: {},
      },
      clientInfo: {
        name: "mcp-workbench",
        version: "1.0.0",
      },
    })) as Record<string, unknown>;

    this.serverCapabilities = result?.capabilities as Record<string, unknown> ?? null;
    this.serverInfo = result?.serverInfo as Record<string, unknown> ?? null;
    this.initialized = true;
    this.addLog("info", `MCP HTTP server initialized: ${this.formatLogPayload({ serverInfo: this.serverInfo, capabilities: this.serverCapabilities })}`);

    // Send initialized notification
    await this.sendNotification("notifications/initialized");
  }

  private async sendNotification(method: string, params?: unknown): Promise<void> {
    if (!this.config) return;
    const cfg = this.config;
    const notif: JsonRpcNotification = {
      jsonrpc: "2.0",
      method,
      params,
    };

    const url = cfg.baseUrl.replace(/\/+$/, "");
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (this.sessionId) headers["mcp-session-id"] = this.sessionId;

    try {
      await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(notif),
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      // Notifications are fire-and-forget
    }
  }

  // ---- Tools ------------------------------------------------------------

  async listTools(): Promise<McpTool[]> {
    this.addLog("info", "tools/list request");
    const result = (await this.sendRequest("tools/list")) as { tools?: McpTool[] };
    const tools = result?.tools ?? [];
    this.addLog("info", `tools/list response: ${tools.length} tool(s)`);
    return tools;
  }

  async callTool(name: string, args?: Record<string, unknown>): Promise<unknown> {
    const params = { name, arguments: args ?? {} };
    this.addLog("info", `tools/call request: ${this.formatLogPayload(params)}`);
    try {
      const result = await this.sendRequest("tools/call", params);
      this.addLog("info", `tools/call response (${name}): ${this.formatLogPayload(result)}`);
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.addLog("error", `tools/call error (${name}): ${message}`);
      throw err;
    }
  }

  // ---- Resources --------------------------------------------------------

  async listResources(): Promise<McpResource[]> {
    const result = (await this.sendRequest("resources/list")) as { resources?: McpResource[] };
    return result?.resources ?? [];
  }

  async listResourceTemplates(): Promise<McpResourceTemplate[]> {
    const result = (await this.sendRequest("resources/templates/list")) as {
      resourceTemplates?: McpResourceTemplate[];
    };
    return result?.resourceTemplates ?? [];
  }

  async readResource(uri: string): Promise<McpResourceContent[]> {
    const result = (await this.sendRequest("resources/read", { uri })) as {
      contents?: McpResourceContent[];
    };
    return result?.contents ?? [];
  }

  // ---- Prompts ----------------------------------------------------------

  async listPrompts(): Promise<McpPrompt[]> {
    const result = (await this.sendRequest("prompts/list")) as { prompts?: McpPrompt[] };
    return result?.prompts ?? [];
  }

  async getPrompt(name: string, args?: Record<string, string>): Promise<unknown> {
    return this.sendRequest("prompts/get", { name, arguments: args });
  }

  // ---- Logs -------------------------------------------------------------

  getLogs(): { timestamp: number; level: string; message: string }[] {
    return [...this.logs];
  }

  clearLogs(): void {
    this.logs = [];
    this.emit("logsCleared");
  }
}

// ---- Singleton accessors ------------------------------------------------

let httpClientInstance: McpHttpClient | null = null;

export function getHttpClient(): McpHttpClient {
  if (!httpClientInstance) {
    httpClientInstance = new McpHttpClient();
  }
  return httpClientInstance;
}
