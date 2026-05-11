import { useState, useEffect } from "react";
import type { ServerConfig } from "../lib/types";

interface SettingsPageProps {
 config: ServerConfig;
 onConfigChange: (config: ServerConfig) => void;
 theme: "dark" | "light";
 onToggleTheme: () => void;
}

const TRANSPORT_MODES = [
 { value: "stdio", label: "STDIO", desc: "Spawn as child process, communicate via stdin/stdout" },
 { value: "http", label: "HTTP", desc: "Connect to HTTP endpoint (Streamable HTTP or SSE)" },
];

const ENV_LINES_REGEX = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/m;

export function SettingsPage({ config, onConfigChange, theme, onToggleTheme }: SettingsPageProps) {
 const [command, setCommand] = useState(config.command);
 const [argsStr, setArgsStr] = useState((config.args ?? []).join(" "));
 const [cwd, setCwd] = useState(config.cwd);
 const [envStr, setEnvStr] = useState(() => {
   if (!config.env) return "";
   return Object.entries(config.env)
     .map(([k, v]) => k + "=" + v)
     .join("\n");
 });
 const [transportMode, setTransportMode] = useState<"stdio" | "http">(
   (config.transport as "stdio" | "http") ?? "stdio"
 );
 const [httpEndpoint, setHttpEndpoint] = useState(config.httpEndpoint ?? "");
 const [saved, setSaved] = useState(false);

 // Sync local state when config changes externally
 useEffect(() => {
   setCommand(config.command);
   setArgsStr((config.args ?? []).join(" "));
   setCwd(config.cwd);
   if (config.env) {
     setEnvStr(
       Object.entries(config.env)
         .map(([k, v]) => k + "=" + v)
         .join("\n")
     );
   } else {
     setEnvStr("");
   }
   setTransportMode((config.transport as "stdio" | "http") ?? "stdio");
   setHttpEndpoint(config.httpEndpoint ?? "");
 }, [config]);

 const handleSave = () => {
   const args = argsStr
     .split(/\s+/)
     .map((s) => s.trim())
     .filter(Boolean);

   const env: Record<string, string> = {};
   for (const line of envStr.split("\n")) {
     const trimmed = line.trim();
     if (!trimmed) continue;
     const eqIdx = trimmed.indexOf("=");
     if (eqIdx > 0) {
       env[trimmed.slice(0, eqIdx)] = trimmed.slice(eqIdx + 1);
     }
   }

   onConfigChange({
     command,
     args,
     cwd,
     env: Object.keys(env).length > 0 ? env : undefined,
     transport: transportMode,
     httpEndpoint: transportMode === "http" ? httpEndpoint : undefined,
   });
   setSaved(true);
   setTimeout(() => setSaved(false), 2000);
 };

 return (
   <div className="p-6 max-w-2xl space-y-6 overflow-y-auto">
     <div>
       <h1 className="text-xl font-semibold text-primary ">Settings</h1>
       <p className="text-sm text-muted mt-1">Configure MCP server connection and application preferences</p>
     </div>

     {/* Security warning */}
     <div className="bg-amber-900/20 border border-amber-800/30 rounded-xl px-4 py-3">
       <p className="text-xs text-amber-300">
         <strong>Security Notice:</strong> Settings are saved locally in browser storage.
         Do not store production secrets here. Use environment variables via your deployment platform.
       </p>
     </div>

     {/* Transport mode */}
     <div className="bg-card border border-theme rounded-xl p-5 space-y-4">
       <h2 className="text-sm font-medium text-secondary ">Transport Mode</h2>
       <div className="space-y-2">
         {TRANSPORT_MODES.map((mode) => (
           <label
             key={mode.value}
             className={"flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors " +
               (transportMode === mode.value
                 ? "bg-zinc-800 border-amber-600/50"
                 : "bg-hover border-zinc-700 hover:border-zinc-600")}
           >
             <input
               type="radio"
               name="transport"
               value={mode.value}
               checked={transportMode === mode.value}
               onChange={() => setTransportMode(mode.value as "stdio" | "http")}
               className="mt-0.5 accent-amber-500"
             />
             <div>
               <div className="text-sm font-medium text-zinc-200">{mode.label}</div>
               <div className="text-xs text-muted mt-0.5">{mode.desc}</div>
             </div>
           </label>
         ))}
       </div>
     </div>

     {/* HTTP endpoint (shown only when HTTP mode is selected) */}
     {transportMode === "http" && (
       <div className="bg-card border border-theme rounded-xl p-5 space-y-3">
         <h2 className="text-sm font-medium text-secondary ">HTTP Endpoint</h2>
         <div>
           <label className="block text-xs text-muted mb-1">Server URL</label>
           <input
             type="url"
             value={httpEndpoint}
             onChange={(e) => setHttpEndpoint(e.target.value)}
             placeholder="http://localhost:3000/mcp"
             className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:ring-1 focus:ring-amber-500/50 font-mono"
           />
           <p className="text-xs text-dim mt-1">
             Full URL to the MCP endpoint (Streamable HTTP: POST/GET /mcp, SSE: /sse)
           </p>
         </div>
       </div>
     )}

     {/* STDIO server config */}
     {transportMode === "stdio" && (
       <div className="bg-card border border-theme rounded-xl p-5 space-y-4">
         <h2 className="text-sm font-medium text-secondary ">STDIO Server Configuration</h2>

         <div className="space-y-3">
           <div>
             <label className="block text-xs text-muted mb-1">Command</label>
             <input
               type="text"
               value={command}
               onChange={(e) => setCommand(e.target.value)}
               className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:ring-1 focus:ring-amber-500/50 font-mono"
               placeholder="node"
             />
           </div>

           <div>
             <label className="block text-xs text-muted mb-1">Arguments (space-separated)</label>
             <input
               type="text"
               value={argsStr}
               onChange={(e) => setArgsStr(e.target.value)}
               className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:ring-1 focus:ring-amber-500/50 font-mono"
               placeholder="dist/index.js"
             />
           </div>

           <div>
             <label className="block text-xs text-muted mb-1">Working Directory</label>
             <input
               type="text"
               value={cwd}
               onChange={(e) => setCwd(e.target.value)}
               className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:ring-1 focus:ring-amber-500/50 font-mono"
               placeholder="/path/to/mcp-server"
             />
           </div>

           <div>
             <label className="block text-xs text-muted mb-1">
               Environment Variables (one per line: KEY=VALUE)
             </label>
             <textarea
               value={envStr}
               onChange={(e) => setEnvStr(e.target.value)}
               className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 font-mono focus:outline-none focus:ring-1 focus:ring-amber-500/50 resize-none"
               rows={4}
               placeholder="CLAUDE_CODE_SRC_ROOT=/path/to/src"
             />
           </div>
         </div>

         <button
           onClick={handleSave}
           className="px-5 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-sm font-medium transition-colors"
         >
           {saved ? "Saved" : "Save Settings"}
         </button>
       </div>
     )}

     {/* Appearance */}
     <div className="bg-card border border-theme rounded-xl p-5 space-y-3">
       <h2 className="text-sm font-medium text-secondary ">Appearance</h2>
       <div className="flex items-center justify-between">
         <div>
           <div className="text-sm text-zinc-200">Theme</div>
           <div className="text-xs text-muted mt-0.5">
             Current: {theme === "dark" ? "Dark Mode" : "Light Mode"}
           </div>
         </div>
         <button
           onClick={onToggleTheme}
           className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-sm transition-colors"
         >
           {theme === "dark" ? "Switch to Light" : "Switch to Dark"}
         </button>
       </div>
     </div>

     {/* About */}
     <div className="bg-card border border-theme rounded-xl p-5 space-y-2">
       <h2 className="text-sm font-medium text-secondary ">About</h2>
       <div className="text-xs text-muted space-y-1">
         <p>MCP Workbench v1.0.0</p>
         <p>Built with Electron + React + TypeScript + Tailwind CSS</p>
         <p>Connects to MCP servers via stdio JSON-RPC protocol</p>
       </div>
     </div>
   </div>
 );
}
