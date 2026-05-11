import { useState, useEffect, useCallback } from "react";
import * as api from "../lib/api";
import type { ServerConfig } from "../lib/types";

interface ServerStatus {
 running: boolean;
 initialized: boolean;
 capabilities: Record<string, unknown> | null;
 info: Record<string, unknown> | null;
}

interface ServerInfoDetail {
 transportType: string;
 nodeVersion: string;
 mcpSdkVersion: string;
}

export function ServersPage({ config: defaultConfig }: { config: ServerConfig }) {
 const [status, setStatus] = useState<ServerStatus>({
 running: false,
 initialized: false,
 capabilities: null,
 info: null,
 });
 const [starting, setStarting] = useState(false);
 const [stopping, setStopping] = useState(false);
 const [error, setError] = useState<string | null>(null);
 const [serverDetail, setServerDetail] = useState<ServerInfoDetail>({
 transportType: "stdio",
 nodeVersion: "",
 mcpSdkVersion: "",
 });

 const checkStatus = useCallback(async () => {
 try {
 const info = await api.serverInfo();
 setStatus(info);
 if (info.info?.serverInfo) {
 const si = info.info.serverInfo as Record<string, unknown>;
 setServerDetail({
 transportType: si.transportType as string || "stdio",
 nodeVersion: si.nodeVersion as string || "",
 mcpSdkVersion: si.mcpSdkVersion as string || si.version as string || "",
 });
 }
 } catch {
 setStatus({ running: false, initialized: false, capabilities: null, info: null });
 }
 }, []);

 useEffect(() => {
 checkStatus();
 const interval = setInterval(checkStatus, 3000);
 return () => clearInterval(interval);
 }, [checkStatus]);

 const handleStart = async () => {
 setStarting(true);
 setError(null);
 try {
 // Set transport mode if specified in config
 if (defaultConfig.transport) {
 await api.setTransportMode(defaultConfig.transport);
 }
 // Pass the appropriate config shape based on transport mode
 if (defaultConfig.transport === "http" && defaultConfig.httpEndpoint) {
 await api.serverStart({
 baseUrl: defaultConfig.httpEndpoint,
 timeout: defaultConfig.httpTimeout ?? 30000,
 });
 } else {
 await api.serverStart({
 command: defaultConfig.command,
 args: defaultConfig.args,
 cwd: defaultConfig.cwd,
 env: defaultConfig.env,
 });
 }
 // Wait for initialization
 await new Promise((r) => setTimeout(r, 1500));
 await checkStatus();
 } catch (err) {
 setError(err instanceof Error ? err.message : "Failed to start server");
 } finally {
 setStarting(false);
 }
 };

 const handleStop = async () => {
 setStopping(true);
 setError(null);
 try {
 await api.serverStop();
 await checkStatus();
 } catch (err) {
 setError(err instanceof Error ? err.message : "Failed to stop server");
 } finally {
 setStopping(false);
 }
 };

 const handleRestart = async () => {
 setError(null);
 try {
 await api.serverStop();
 await new Promise((r) => setTimeout(r, 500));
 // Set transport mode if specified in config
 if (defaultConfig.transport) {
 await api.setTransportMode(defaultConfig.transport);
 }
 // Send correct config based on transport mode
 if (defaultConfig.transport === "http" && defaultConfig.httpEndpoint) {
 await api.serverStart({
 baseUrl: defaultConfig.httpEndpoint,
 timeout: defaultConfig.httpTimeout ?? 30000,
 });
 } else {
 await api.serverStart({
 command: defaultConfig.command,
 args: defaultConfig.args,
 cwd: defaultConfig.cwd,
 env: defaultConfig.env,
 });
 }
 await new Promise((r) => setTimeout(r, 1500));
 await checkStatus();
 } catch (err) {
 setError(err instanceof Error ? err.message : "Failed to restart server");
 }
 };

 return (
 <div className="p-6 max-w-3xl space-y-6 overflow-y-auto">
 <div>
 <h1 className="text-xl font-semibold text-primary ">MCP Server</h1>
 <p className="text-sm text-muted mt-1">Manage your MCP server connection</p>
 </div>

 {/* Status card */}
 <div className="bg-card border border-theme rounded-xl p-5 space-y-4">
 <div className="flex items-center justify-between">
 <div className="flex items-center gap-3">
 <span
 className={`inline-block w-3 h-3 rounded-full ${
 status.running
 ? status.initialized
 ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.4)]"
 : "bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.4)]"
 : "bg-red-500/50"
 }`}
 />
 <div>
 <span className="text-sm font-medium text-primary ">
 {status.running
 ? status.initialized
 ? "Connected & Initialized"
 : "Connected (initializing...)"
 : "Disconnected"}
 </span>
 </div>
 </div>
 <div className="flex gap-2">
 {!status.running ? (
 <button
 onClick={handleStart}
 disabled={starting}
 className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-700 dark:disabled:bg-zinc-700 text-white text-sm font-medium transition-colors"
 >
 {starting ? "Starting..." : "Start"}
 </button>
 ) : (
 <>
 <button
 onClick={handleRestart}
 className="px-4 py-1.5 rounded-lg bg-zinc-700 dark:bg-zinc-700 hover:bg-zinc-600 text-primary text-sm transition-colors"
 >
 Restart
 </button>
 <button
 onClick={handleStop}
 disabled={stopping}
 className="px-4 py-1.5 rounded-lg bg-red-700 hover:bg-red-600 disabled:bg-zinc-700 text-white text-sm transition-colors"
 >
 {stopping ? "Stopping..." : "Stop"}
 </button>
 </>
 )}
 </div>
 </div>

 {error && (
 <div className="bg-red-900/20 border border-red-800/30 rounded-lg px-4 py-2 text-sm text-red-300">
 {error}
 </div>
 )}
 </div>

 {/* Server details grid */}
 <div className="grid grid-cols-2 gap-4">
 {/* Configuration */}
 <div className="bg-card border border-theme rounded-xl p-5 space-y-3">
 <h2 className="text-sm font-medium text-secondary ">Configuration</h2>
 <div className="space-y-2.5 text-sm">
 <div className="flex justify-between">
 <span className="text-muted">Command</span>
 <span className="text-secondary font-mono text-xs">{defaultConfig.command}</span>
 </div>
 <div className="flex justify-between">
 <span className="text-muted">Arguments</span>
 <span className="text-secondary font-mono text-xs">{(defaultConfig.args ?? []).join(" ")}</span>
 </div>
 <div className="flex justify-between">
 <span className="text-muted">Working Directory</span>
 <span className="text-secondary font-mono text-xs">{defaultConfig.cwd || "(not set)"}</span>
 </div>
 <div className="flex justify-between">
 <span className="text-muted">Environment Vars</span>
 <span className="text-secondary font-mono text-xs">
 {defaultConfig.env ? `${Object.keys(defaultConfig.env).length} set` : "None"}
 </span>
 </div>
 </div>
 </div>

 {/* Runtime info */}
 <div className="bg-card border border-theme rounded-xl p-5 space-y-3">
 <h2 className="text-sm font-medium text-secondary ">Runtime</h2>
 <div className="space-y-2.5 text-sm">
 <div className="flex justify-between">
 <span className="text-muted">Transport</span>
 <span className="text-secondary font-mono text-xs">
 {serverDetail.transportType}
 </span>
 </div>
 <div className="flex justify-between">
 <span className="text-muted">Node.js</span>
 <span className="text-secondary font-mono text-xs">
 {serverDetail.nodeVersion || "—"}
 </span>
 </div>
 <div className="flex justify-between">
 <span className="text-muted">MCP SDK</span>
 <span className="text-secondary font-mono text-xs">
 {serverDetail.mcpSdkVersion || "—"}
 </span>
 </div>
 <div className="flex justify-between">
 <span className="text-muted">Initialized</span>
 <span className={`font-mono text-xs ${status.initialized ? "text-emerald-400" : "text-muted"}`}>
 {status.initialized ? "Yes" : "No"}
 </span>
 </div>
 </div>
 </div>
 </div>

 {/* Server info */}
 {status.info && (
 <div className="bg-card border border-theme rounded-xl p-5 space-y-3">
 <h2 className="text-sm font-medium text-secondary ">Server Info</h2>
 <div className="text-sm text-zinc-400 font-mono text-xs space-y-1 max-h-48 overflow-y-auto">
 {JSON.stringify(status.info, null, 2)}
 </div>
 </div>
 )}

 {/* Capabilities */}
 {status.capabilities && (
 <div className="bg-card border border-theme rounded-xl p-5 space-y-3">
 <h2 className="text-sm font-medium text-secondary ">Capabilities</h2>
 <div className="text-sm text-zinc-400 font-mono text-xs space-y-1 max-h-48 overflow-y-auto">
 {JSON.stringify(status.capabilities, null, 2)}
 </div>
 </div>
 )}
 </div>
 );
}
