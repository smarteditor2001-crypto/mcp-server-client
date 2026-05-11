/**
 * Renderer-side API — wraps window.mcpApi with typed helpers.
 */

import type {
 McpTool,
 McpResource,
 McpResourceTemplate,
 McpResourceContent,
 McpPrompt,
 LogEntry,
 ServerConfig,
 YoutubeStatus,
} from "./types";

function getApi() {
 if (!window.mcpApi) {
 throw new Error("MCP API not available (preload script may not be loaded)");
 }
 return window.mcpApi;
}

// ---- Server lifecycle -------------------------------------------------

export async function serverStart(config: ServerConfig) {
 return getApi().serverStart(config);
}

export async function serverStop() {
 return getApi().serverStop();
}

export async function serverStatus() {
 return getApi().serverStatus();
}

export async function serverInfo() {
 return getApi().serverInfo();
}

// ---- Tools ------------------------------------------------------------

export async function listTools(): Promise<McpTool[]> {
 const result = await getApi().listTools();
 return result as McpTool[];
}

export async function callTool(name: string, args: Record<string, unknown>) {
 return getApi().callTool(name, args);
}

export async function youtubeStatus(): Promise<YoutubeStatus> {
 const result = await getApi().youtubeStatus();
 return result as YoutubeStatus;
}

// ---- Resources --------------------------------------------------------

export async function listResources(): Promise<McpResource[]> {
 const result = await getApi().listResources();
 return result as McpResource[];
}

export async function listResourceTemplates(): Promise<McpResourceTemplate[]> {
 const result = await getApi().listResourceTemplates();
 return result as McpResourceTemplate[];
}

export async function readResource(uri: string): Promise<McpResourceContent[]> {
 const result = await getApi().readResource(uri);
 return result as McpResourceContent[];
}

// ---- Prompts ----------------------------------------------------------

export async function listPrompts(): Promise<McpPrompt[]> {
 const result = await getApi().listPrompts();
 return result as McpPrompt[];
}

export async function getPrompt(name: string, args?: Record<string, string>) {
 return getApi().getPrompt(name, args);
}

// ---- Logs -------------------------------------------------------------

export async function getLogs(): Promise<LogEntry[]> {
 const result = await getApi().getLogs();
 return result as LogEntry[];
}

export async function clearLogs() {
 return getApi().clearLogs();
}


// ---- Transport ----------------------------------------------------------

export async function setTransportMode(mode: "stdio" | "http") {
  return getApi().setTransportMode(mode);
}
// ---- Event listeners --------------------------------------------------

export function onLog(
 callback: (entry: LogEntry) => void
): () => void {
 return getApi().onLog(callback);
}

export function onStderr(callback: (text: string) => void): () => void {
 return getApi().onStderr(callback);
}

export function onServerExit(
 callback: (info: { code: number | null; signal: string | null }) => void
): () => void {
 return getApi().onServerExit(callback);
}
