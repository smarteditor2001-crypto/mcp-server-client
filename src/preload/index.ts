/**
 * Preload script — exposes a safe, typed API to the renderer via contextBridge.
 *
 * Compiled to CommonJS by tsconfig.preload.json so that `require("electron")`
 * works reliably in sandbox mode (Electron sandbox preload loader injects `require`).
 *
 * No fs, child_process, process.env, or raw ipcRenderer is exposed.
 * Only specific IPC channels with validated inputs are available.
 */

import { contextBridge, ipcRenderer } from "electron";

// ---------------------------------------------------------------------------
// Safe API exposed to renderer
// ---------------------------------------------------------------------------

const api = {
  // ---- Server lifecycle -------------------------------------------------

  serverStart: (config: unknown): Promise<{ success: boolean }> =>
    ipcRenderer.invoke("mcp:server:start", config),

  serverStop: (): Promise<{ success: boolean }> =>
    ipcRenderer.invoke("mcp:server:stop"),

  serverStatus: (): Promise<{ running: boolean; initialized: boolean }> =>
    ipcRenderer.invoke("mcp:server:status"),

  serverInfo: (): Promise<{
    running: boolean;
    initialized: boolean;
    capabilities: Record<string, unknown> | null;
    info: Record<string, unknown> | null;
  }> => ipcRenderer.invoke("mcp:server:info"),

  // ---- Transport --------------------------------------------------------

  setTransportMode: (mode: "stdio" | "http"): Promise<{ transport: string }> =>
    ipcRenderer.invoke("mcp:transport:mode", mode),

  // ---- Tools ------------------------------------------------------------

  listTools: (): Promise<unknown> => ipcRenderer.invoke("mcp:tools:list"),

  callTool: (name: string, args: Record<string, unknown>): Promise<unknown> =>
    ipcRenderer.invoke("mcp:tool:call", name, args),

  youtubeStatus: (): Promise<unknown> =>
    ipcRenderer.invoke("mcp:youtube:status"),

  // ---- Resources --------------------------------------------------------

  listResources: (): Promise<unknown> =>
    ipcRenderer.invoke("mcp:resources:list"),

  listResourceTemplates: (): Promise<unknown> =>
    ipcRenderer.invoke("mcp:resources:templates"),

  readResource: (uri: string): Promise<unknown> =>
    ipcRenderer.invoke("mcp:resource:read", uri),

  // ---- Prompts ----------------------------------------------------------

  listPrompts: (): Promise<unknown> => ipcRenderer.invoke("mcp:prompts:list"),

  getPrompt: (name: string, args?: Record<string, string>): Promise<unknown> =>
    ipcRenderer.invoke("mcp:prompt:get", name, args),

  // ---- Logs -------------------------------------------------------------

  getLogs: (): Promise<unknown> => ipcRenderer.invoke("mcp:logs:get"),

  clearLogs: (): Promise<void> => ipcRenderer.invoke("mcp:logs:clear"),

  // ---- Log event listeners (main -> renderer) ---------------------------

  onLog: (callback: (entry: { timestamp: number; level: string; message: string }) => void) => {
    const handler = (_event: unknown, entry: { timestamp: number; level: string; message: string }) =>
      callback(entry);
    ipcRenderer.on("mcp:log", handler);
    return () => ipcRenderer.removeListener("mcp:log", handler);
  },

  onStderr: (callback: (text: string) => void) => {
    const handler = (_event: unknown, text: string) => callback(text);
    ipcRenderer.on("mcp:stderr", handler);
    return () => ipcRenderer.removeListener("mcp:stderr", handler);
  },

  onServerExit: (callback: (info: { code: number | null; signal: string | null }) => void) => {
    const handler = (_event: unknown, info: { code: number | null; signal: string | null }) =>
      callback(info);
    ipcRenderer.on("mcp:exit", handler);
    return () => ipcRenderer.removeListener("mcp:exit", handler);
  },
};

contextBridge.exposeInMainWorld("mcpApi", api);

export type McpApi = typeof api;
