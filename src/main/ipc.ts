/**
 * IPC handlers — validated bridge between main process and renderer.
 *
 * Every IPC request is validated before reaching the MCP client.
 * No raw shell commands, file reads, or env access is exposed.
 *
 * Supports:
 *   - STDIO transport: spawns server as child process
 *   - HTTP transport: connects to remote MCP endpoint
 */

import { app, ipcMain, type BrowserWindow } from "electron";
import { spawn } from "node:child_process";
import { existsSync, accessSync, constants } from "node:fs";
import path from "node:path";
import { getClient, getHttpClient, type McpServerConfig, type McpHttpConfig, isValidMcpHttpUrl } from "./mcpClient.js";

// ---------------------------------------------------------------------------
// Channel names (strict — no dynamic channels)
// ---------------------------------------------------------------------------

const CHANNELS = {
  // Server lifecycle
  SERVER_START: "mcp:server:start",
  SERVER_STOP: "mcp:server:stop",
  SERVER_STATUS: "mcp:server:status",
  SERVER_INFO: "mcp:server:info",

  // Transport
  TRANSPORT_MODE: "mcp:transport:mode",

  // Tools
  TOOLS_LIST: "mcp:tools:list",
  TOOL_CALL: "mcp:tool:call",
  YOUTUBE_STATUS: "mcp:youtube:status",

  // Resources
  RESOURCES_LIST: "mcp:resources:list",
  RESOURCE_TEMPLATES_LIST: "mcp:resources:templates",
  RESOURCE_READ: "mcp:resource:read",

  // Prompts
  PROMPTS_LIST: "mcp:prompts:list",
  PROMPT_GET: "mcp:prompt:get",

  // Logs
  LOGS_GET: "mcp:logs:get",
  LOGS_CLEAR: "mcp:logs:clear",
} as const;

// ---------------------------------------------------------------------------
// Transport mode state
// ---------------------------------------------------------------------------

type TransportMode = "stdio" | "http";
let currentTransport: TransportMode = "stdio";

function getActiveClient() {
  return currentTransport === "http" ? getHttpClient() : getClient();
}

function getProjectRoot(): string {
  if (app.isPackaged) {
    return process.resourcesPath;
  }
  return path.resolve(app.getAppPath(), "..");
}

function getBundledMcpServerDir(): string {
  return path.join(getProjectRoot(), "mcp-server");
}

function getDefaultSourceRoot(): string {
  return path.join(getProjectRoot(), "src");
}

function normalizeServerConfig(config: McpServerConfig): McpServerConfig {
  const cwd = config.cwd || getBundledMcpServerDir();
  const args = config.args.length > 0 ? config.args : ["dist/index.js"];
  const env = {
    ...config.env,
  };

  if (!env.CLAUDE_CODE_SRC_ROOT) {
    env.CLAUDE_CODE_SRC_ROOT = getDefaultSourceRoot();
  }

  return {
    ...config,
    command: config.command || "node",
    args,
    cwd,
    env,
  };
}

function resolveEntryPath(config: McpServerConfig): string | null {
  const firstArg = config.args[0];
  if (!firstArg || firstArg.startsWith("-") || !firstArg.endsWith(".js")) {
    return null;
  }
  return path.isAbsolute(firstArg) ? firstArg : path.resolve(config.cwd, firstArg);
}

// ---------------------------------------------------------------------------
// Validators
// ---------------------------------------------------------------------------

function isValidString(val: unknown): val is string {
  return typeof val === "string" && val.length > 0 && val.length <= 5000;
}

function isValidToolName(val: unknown): val is string {
  return typeof val === "string" && val.length > 0 && val.length <= 200 && /^[a-zA-Z0-9_-]+$/.test(val);
}

function isValidUri(val: unknown): val is string {
  return typeof val === "string" && val.length > 0 && val.length <= 2000 && !val.includes("\n");
}

function isValidPromptName(val: unknown): val is string {
  return typeof val === "string" && val.length > 0 && val.length <= 200;
}

function checkBinary(command: string, args: string[]): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: "ignore", shell: false });
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      resolve(false);
    }, 2000);
    child.on("error", () => {
      clearTimeout(timer);
      resolve(false);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve(code === 0);
    });
  });
}

/** Validate STDIO server config + verify command/cwd exist at spawn time. */
function isValidServerConfig(val: unknown): val is McpServerConfig {
  if (!val || typeof val !== "object") return false;
  const cfg = val as Record<string, unknown>;
  if (
    typeof cfg.command !== "string" ||
    cfg.command.length === 0 ||
    cfg.command.length > 500
  ) return false;
  if (
    !Array.isArray(cfg.args) ||
    !cfg.args.every((a: unknown) => typeof a === "string" && a.length <= 1000)
  ) return false;
  if (
    typeof cfg.cwd !== "string" ||
    cfg.cwd.length > 2000
  ) return false;

  // Validate env entries if present
  if (cfg.env !== undefined) {
    if (typeof cfg.env !== "object" || cfg.env === null || Array.isArray(cfg.env)) return false;
    const env = cfg.env as Record<string, unknown>;
    const keys = Object.keys(env);
    if (keys.length > 100) return false; // prevent env overflow
    for (const [k, v] of Object.entries(env)) {
      if (typeof k !== "string" || k.length === 0 || k.length > 500) return false;
      if (typeof v !== "string" || v.length > 10000) return false;
    }
  }

  return true;
}

/** Runtime validation — checks the command exists and cwd exists. */
function validateServerRuntime(config: McpServerConfig): string | null {
  // Validate working directory if set
  if (config.cwd) {
    if (!existsSync(config.cwd)) {
      return `Working directory does not exist: ${config.cwd}`;
    }
    try {
      accessSync(config.cwd, constants.R_OK);
    } catch {
      return `Working directory is not readable: ${config.cwd}`;
    }
  }

  // Validate command — check if it exists (allow simple names like "node" that are in PATH)
  if (config.command.includes("/") || config.command.includes("\\")) {
    if (!existsSync(config.command)) {
      return `Command not found: ${config.command}`;
    }
    try {
      accessSync(config.command, constants.X_OK);
    } catch {
      return `Command is not executable: ${config.command}`;
    }
  }

  const entryPath = resolveEntryPath(config);
  if (entryPath && !existsSync(entryPath)) {
    return [
      `MCP server entry file was not found: ${entryPath}`,
      "Build the server first with: npm run build:mcp",
      `Expected cwd: ${config.cwd}`,
      `Expected args: ${config.args.join(" ")}`,
    ].join("\n");
  }

  return null;
}

/** Validate HTTP transport config with URL validation. */
function isValidHttpConfig(val: unknown): val is McpHttpConfig {
  if (!val || typeof val !== "object") return false;
  const cfg = val as Record<string, unknown>;
  if (typeof cfg.baseUrl !== "string") return false;
  const urlCheck = isValidMcpHttpUrl(cfg.baseUrl);
  if (!urlCheck.valid) return false;
  if (cfg.timeout !== undefined && (typeof cfg.timeout !== "number" || cfg.timeout < 1000 || cfg.timeout > 120_000)) {
    return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Register all IPC handlers
// ---------------------------------------------------------------------------

export function registerIpcHandlers(mainWindow: BrowserWindow): void {
  // ---- Transport mode ---------------------------------------------------

  ipcMain.handle(CHANNELS.TRANSPORT_MODE, async (_event, mode: unknown) => {
    if (mode !== "stdio" && mode !== "http") {
      throw new Error('Transport mode must be "stdio" or "http"');
    }
    // Stop current client if running
    const client = getActiveClient();
    if (client.isRunning) {
      await client.stop();
    }
    currentTransport = mode as TransportMode;
    return { transport: currentTransport };
  });

  // ---- Server lifecycle -------------------------------------------------

  ipcMain.handle(CHANNELS.SERVER_START, async (_event, config: unknown) => {
    if (currentTransport === "http") {
      if (!isValidHttpConfig(config)) {
        throw new Error("Invalid HTTP configuration: URL must be a valid http/https URL");
      }
      const httpConfig = config as McpHttpConfig;
      const client = getHttpClient();
      if (client.isRunning) {
        await client.stop();
      }
      await client.start(httpConfig);
      await client.initialize();
      return { success: true };
    }

    // STDIO mode
    if (!isValidServerConfig(config)) {
      throw new Error("Invalid server configuration");
    }
    const stdioConfig = normalizeServerConfig(config as McpServerConfig);

    // Runtime validation
    const runtimeErr = validateServerRuntime(stdioConfig);
    if (runtimeErr) {
      throw new Error(runtimeErr);
    }

    const client = getClient();
    if (client.isRunning) {
      await client.stop();
    }

    await client.start(stdioConfig);
    await client.initialize();
    return { success: true };
  });

  ipcMain.handle(CHANNELS.SERVER_STOP, async () => {
    const client = getActiveClient();
    if (client.isRunning) {
      await client.stop();
    }
    return { success: true };
  });

  ipcMain.handle(CHANNELS.SERVER_STATUS, () => {
    const client = getActiveClient();
    return {
      running: client.isRunning,
      initialized: client.isInitialized,
      transport: currentTransport,
    };
  });

  ipcMain.handle(CHANNELS.SERVER_INFO, () => {
    const client = getActiveClient();
    return {
      running: client.isRunning,
      initialized: client.isInitialized,
      capabilities: client.capabilities,
      info: client.info,
      transport: currentTransport,
    };
  });

  // ---- Tools ------------------------------------------------------------

  ipcMain.handle(CHANNELS.TOOLS_LIST, async () => {
    const client = getActiveClient();
    if (!client.isRunning || !client.isInitialized) {
      throw new Error("Server not initialized");
    }
    return client.listTools();
  });

  ipcMain.handle(CHANNELS.TOOL_CALL, async (_event, name: unknown, args: unknown) => {
    if (!isValidToolName(name)) {
      throw new Error("Invalid tool name");
    }
    if (args !== undefined && (typeof args !== "object" || args === null || Array.isArray(args))) {
      throw new Error("Tool arguments must be an object");
    }
    const client = getActiveClient();
    if (!client.isRunning || !client.isInitialized) {
      throw new Error("Server not initialized");
    }
    return client.callTool(name, (args ?? {}) as Record<string, unknown>);
  });

  ipcMain.handle(CHANNELS.YOUTUBE_STATUS, async () => {
    const ytdlpBin = process.env.YTDLP_BIN || "yt-dlp";
    return {
      serverRunning: getActiveClient().isRunning,
      serverInitialized: getActiveClient().isInitialized,
      youtubeApiKeyConfigured: Boolean(process.env.YOUTUBE_API_KEY),
      ytdlpBin,
      ytdlpAvailable: await checkBinary(ytdlpBin, ["--version"]),
      downloadsEnabled: process.env.ENABLE_YOUTUBE_DOWNLOADS === "true",
      downloadsDir: process.env.YTDLP_DOWNLOADS_DIR || "./downloads",
    };
  });

  // ---- Resources --------------------------------------------------------

  ipcMain.handle(CHANNELS.RESOURCES_LIST, async () => {
    const client = getActiveClient();
    if (!client.isRunning || !client.isInitialized) {
      throw new Error("Server not initialized");
    }
    return client.listResources();
  });

  ipcMain.handle(CHANNELS.RESOURCE_TEMPLATES_LIST, async () => {
    const client = getActiveClient();
    if (!client.isRunning || !client.isInitialized) {
      throw new Error("Server not initialized");
    }
    return client.listResourceTemplates();
  });

  ipcMain.handle(CHANNELS.RESOURCE_READ, async (_event, uri: unknown) => {
    if (!isValidUri(uri)) {
      throw new Error("Invalid resource URI");
    }
    const client = getActiveClient();
    if (!client.isRunning || !client.isInitialized) {
      throw new Error("Server not initialized");
    }
    return client.readResource(uri);
  });

  // ---- Prompts ----------------------------------------------------------

  ipcMain.handle(CHANNELS.PROMPTS_LIST, async () => {
    const client = getActiveClient();
    if (!client.isRunning || !client.isInitialized) {
      throw new Error("Server not initialized");
    }
    return client.listPrompts();
  });

  ipcMain.handle(CHANNELS.PROMPT_GET, async (_event, name: unknown, args: unknown) => {
    if (!isValidPromptName(name)) {
      throw new Error("Invalid prompt name");
    }
    if (args !== undefined && (typeof args !== "object" || args === null)) {
      throw new Error("Prompt arguments must be an object");
    }
    const client = getActiveClient();
    if (!client.isRunning || !client.isInitialized) {
      throw new Error("Server not initialized");
    }
    return client.getPrompt(name, (args ?? {}) as Record<string, string>);
  });

  // ---- Logs -------------------------------------------------------------

  ipcMain.handle(CHANNELS.LOGS_GET, () => {
    return getActiveClient().getLogs();
  });

  ipcMain.handle(CHANNELS.LOGS_CLEAR, () => {
    getActiveClient().clearLogs();
    return { success: true };
  });

  // ---- Log streaming to renderer ----------------------------------------

  const stdioClient = getClient();
  const httpClient = getHttpClient();

  const forwardLog = (entry: { timestamp: number; level: string; message: string }) => {
    try { mainWindow.webContents.send("mcp:log", entry); } catch {}
  };
  const forwardStderr = (text: string) => {
    try { mainWindow.webContents.send("mcp:stderr", text); } catch {}
  };
  const forwardExit = (info: { code: number | null; signal: string | null }) => {
    try { mainWindow.webContents.send("mcp:exit", info); } catch {}
  };

  stdioClient.on("log", forwardLog);
  stdioClient.on("stderr", forwardStderr);
  stdioClient.on("exit", forwardExit);
  httpClient.on("log", forwardLog);
  httpClient.on("exit", forwardExit);

  // Cleanup listeners when window is closed
  mainWindow.on("closed", () => {
    stdioClient.removeListener("log", forwardLog);
    stdioClient.removeListener("stderr", forwardStderr);
    stdioClient.removeListener("exit", forwardExit);
    httpClient.removeListener("log", forwardLog);
    httpClient.removeListener("exit", forwardExit);
  });
}

export { CHANNELS };
