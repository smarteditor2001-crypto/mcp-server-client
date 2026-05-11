/**
 * React hooks for MCP server state management.
 */

import { useState, useEffect, useCallback, useRef } from "react";
import * as api from "../lib/api";
import type { ServerConfig, McpTool, McpResource, McpResourceTemplate, McpPrompt, LogEntry } from "../lib/types";

// ---------------------------------------------------------------------------
// useServerStatus — polls server status
// ---------------------------------------------------------------------------

export function useServerStatus() {
 const [running, setRunning] = useState(false);
 const [initialized, setInitialized] = useState(false);
 const [checking, setChecking] = useState(true);
 const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

 const checkStatus = useCallback(async () => {
 try {
 const status = await api.serverStatus();
 setRunning(status.running);
 setInitialized(status.initialized);
 } catch {
 setRunning(false);
 setInitialized(false);
 } finally {
 setChecking(false);
 }
 }, []);

 useEffect(() => {
 checkStatus();
 intervalRef.current = setInterval(checkStatus, 2000);
 return () => {
 if (intervalRef.current) clearInterval(intervalRef.current);
 };
 }, [checkStatus]);

 return { running, initialized, checking, refresh: checkStatus };
}

// ---------------------------------------------------------------------------
// useTools — fetch tool list
// ---------------------------------------------------------------------------

export function useTools(running: boolean) {
 const [tools, setTools] = useState<McpTool[]>([]);
 const [loading, setLoading] = useState(false);
 const [error, setError] = useState<string | null>(null);

 const refresh = useCallback(async () => {
 if (!running) {
 setTools([]);
 return;
 }
 setLoading(true);
 setError(null);
 try {
 const result = await api.listTools();
 setTools(result);
 } catch (err) {
 setError(err instanceof Error ? err.message : "Failed to list tools");
 } finally {
 setLoading(false);
 }
 }, [running]);

 useEffect(() => {
 refresh();
 }, [refresh]);

 return { tools, loading, error, refresh };
}

// ---------------------------------------------------------------------------
// useResources — fetch resource list
// ---------------------------------------------------------------------------

export function useResources(running: boolean) {
 const [resources, setResources] = useState<McpResource[]>([]);
 const [templates, setTemplates] = useState<McpResourceTemplate[]>([]);
 const [loading, setLoading] = useState(false);
 const [error, setError] = useState<string | null>(null);

 const refresh = useCallback(async () => {
 if (!running) {
 setResources([]);
 setTemplates([]);
 return;
 }
 setLoading(true);
 setError(null);
 try {
 const [res, temps] = await Promise.all([
 api.listResources(),
 api.listResourceTemplates(),
 ]);
 setResources(res);
 setTemplates(temps);
 } catch (err) {
 setError(err instanceof Error ? err.message : "Failed to list resources");
 } finally {
 setLoading(false);
 }
 }, [running]);

 useEffect(() => {
 refresh();
 }, [refresh]);

 return { resources, templates, loading, error, refresh };
}

// ---------------------------------------------------------------------------
// usePrompts — fetch prompt list
// ---------------------------------------------------------------------------

export function usePrompts(running: boolean) {
 const [prompts, setPrompts] = useState<McpPrompt[]>([]);
 const [loading, setLoading] = useState(false);
 const [error, setError] = useState<string | null>(null);

 const refresh = useCallback(async () => {
 if (!running) {
 setPrompts([]);
 return;
 }
 setLoading(true);
 setError(null);
 try {
 const result = await api.listPrompts();
 setPrompts(result);
 } catch (err) {
 setError(err instanceof Error ? err.message : "Failed to list prompts");
 } finally {
 setLoading(false);
 }
 }, [running]);

 useEffect(() => {
 refresh();
 }, [refresh]);

 return { prompts, loading, error, refresh };
}

// ---------------------------------------------------------------------------
// useLogs — fetch and stream logs
// ---------------------------------------------------------------------------

export function useLogs() {
 const [logs, setLogs] = useState<LogEntry[]>([]);
 const [search, setSearch] = useState("");
 const [levelFilter, setLevelFilter] = useState<string | null>(null);

 useEffect(() => {
   let mounted = true;

   api.getLogs().then((result) => {
     if (mounted && Array.isArray(result)) {
       setLogs(result as LogEntry[]);
     }
   }).catch(() => {
     // Server not running yet — that's fine
   });

   let unsubLog: (() => void) | null = null;
   let unsubStderr: (() => void) | null = null;

   try {
     unsubLog = api.onLog((entry) => {
       if (!mounted) return;
       setLogs((prev) => {
         const next = [...prev, entry];
         return next.length > 5000 ? next.slice(-5000) : next;
       });
     });
   } catch {
     // Preload not ready yet
   }

   try {
     unsubStderr = api.onStderr((text) => {
       if (!mounted) return;
       const lines = text.split("\n").filter(Boolean);
       for (const line of lines) {
         setLogs((prev) => {
           const entry = { timestamp: Date.now(), level: "stderr", message: line };
           const next = [...prev, entry];
           return next.length > 5000 ? next.slice(-5000) : next;
         });
       }
     });
   } catch {
     // Preload not ready yet
   }

   return () => {
     mounted = false;
     unsubLog?.();
     unsubStderr?.();
   };
 }, []);

 const handleClear = useCallback(async () => {
   try {
     await api.clearLogs();
   } catch {
     // Server not running
   }
   setLogs([]);
 }, []);

 const filteredLogs = (logs || []).filter((log) => {
   if (levelFilter && log.level !== levelFilter) return false;
   if (search && !log.message.toLowerCase().includes(search.toLowerCase())) return false;
   return true;
 });

 return { logs: filteredLogs, allLogs: logs || [], search, setSearch, levelFilter, setLevelFilter, clear: handleClear };
}

// ---------------------------------------------------------------------------
// useDefaultConfig — default MCP server config
// ---------------------------------------------------------------------------

export function getDefaultConfig(): ServerConfig {
 return {
 command: "node",
 args: ["dist/index.js"],
 cwd: process.env.CWD ?? "",
 env: {},
 };
}

// ---------------------------------------------------------------------------
// useSettings — persist settings
// ---------------------------------------------------------------------------

export function useSettings() {
 const [config, setConfigInner] = useState<ServerConfig>(() => {
 try {
 const saved = localStorage.getItem("mcp-workbench-config");
 if (saved) return JSON.parse(saved) as ServerConfig;
 } catch {}
 return {
 command: "node",
 args: ["dist/index.js"],
 cwd: "",
 transport: "stdio",
 httpEndpoint: "",
 };
 });

 const setConfig = useCallback(async (cfg: ServerConfig) => {
 // Sync transport mode to backend when changed
 if (cfg.transport && cfg.transport !== config.transport) {
 try {
 await api.setTransportMode(cfg.transport);
 } catch (err) {
 console.error("Failed to set transport mode:", err);
 }
 }
 setConfigInner(cfg);
 localStorage.setItem("mcp-workbench-config", JSON.stringify(cfg));
 }, [config.transport]);

 return { config, setConfig };
}
