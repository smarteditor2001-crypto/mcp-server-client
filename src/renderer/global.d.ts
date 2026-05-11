/**
 * Type declarations for the preload API exposed via contextBridge.
 */

interface McpApi {
  serverStart: (config: unknown) => Promise<{ success: boolean }>;
  serverStop: () => Promise<{ success: boolean }>;
  serverStatus: () => Promise<{ running: boolean; initialized: boolean }>;
  serverInfo: () => Promise<{
    running: boolean;
    initialized: boolean;
    capabilities: Record<string, unknown> | null;
    info: Record<string, unknown> | null;
  }>;
  setTransportMode: (mode: "stdio" | "http") => Promise<{ transport: string }>;
  listTools: () => Promise<unknown>;
  callTool: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  youtubeStatus: () => Promise<unknown>;
  listResources: () => Promise<unknown>;
  listResourceTemplates: () => Promise<unknown>;
  readResource: (uri: string) => Promise<unknown>;
  listPrompts: () => Promise<unknown>;
  getPrompt: (name: string, args?: Record<string, string>) => Promise<unknown>;
  getLogs: () => Promise<unknown>;
  clearLogs: () => Promise<void>;
  onLog: (callback: (entry: { timestamp: number; level: string; message: string }) => void) => () => void;
  onStderr: (callback: (text: string) => void) => () => void;
  onServerExit: (callback: (info: { code: number | null; signal: string | null }) => void) => () => void;
}

declare global {
  interface Window {
    mcpApi: McpApi;
  }
}

// Make this file a module so declare global augmentation works
export {};
