import { useLogs } from "../hooks/useMcp";

// Common patterns to redact from log output
const REDACT_PATTERNS = [
 /(api[_-]?key["']?\s*[:=]\s*["']?)[^"'\s,;}\]]{4,}/gi,
 /(bearer\s+)[a-zA-Z0-9\-._~+/]{20,}/gi,
 /(authorization["']?\s*[:=]\s*["']?)[^"'\s,;}\]]+/gi,
 /(token["']?\s*[:=]\s*["']?)[^"'\s,;}\]]{8,}/gi,
 /(password["']?\s*[:=]\s*["']?)[^"'\s,;}\]]+/gi,
 /(secret["']?\s*[:=]\s*["']?)[^"'\s,;}\]]{4,}/gi,
 /(x-cookie["']?\s*[:=]\s*["']?)[^"'\s,;}\]]+/gi,
 /(cookie["']?\s*[:=]\s*["']?)[^"'\s,;}\]]+/gi,
];

function redactSensitive(text: string): string {
 let result = text;
 for (const pattern of REDACT_PATTERNS) {
 result = result.replace(pattern, "$1[REDACTED]");
 }
 return result;
}

function formatTimestamp(ts: number): string {
 return new Date(ts).toLocaleTimeString("en-US", { hour12: false });
}

function getLevelColor(level: string): string {
 switch (level) {
 case "error":
 case "stderr":
 return "text-red-400";
 case "warn":
 case "warning":
 return "text-amber-400";
 case "info":
 return "text-emerald-400";
 default:
 return "text-muted";
 }
}

const LOG_LEVELS = [
 { value: null, label: "All" },
 { value: "info", label: "Info" },
 { value: "warning", label: "Warning" },
 { value: "error", label: "Error" },
 { value: "stderr", label: "stderr" },
];

export function LogsPage() {
 const { logs, search, setSearch, levelFilter, setLevelFilter, clear } = useLogs();

 return (
 <div className="p-6 h-full flex flex-col">
 {/* Header */}
 <div className="flex items-center justify-between mb-4">
 <div>
 <h1 className="text-xl font-semibold text-primary">Server Logs</h1>
 <p className="text-sm text-muted mt-1">
 {logs.length} log entries
 </p>
 </div>
 <button
 onClick={clear}
 className="px-3 py-1.5 rounded-lg bg-input hover:bg-zinc-700 text-secondary text-sm transition-colors"
 >
 Clear Logs
 </button>
 </div>

 {/* Filters */}
 <div className="flex gap-3 mb-4">
 <input
 type="text"
 value={search}
 onChange={(e) => setSearch(e.target.value)}
 placeholder="Search logs..."
 className="flex-1 bg-card border border-theme rounded-lg px-3 py-1.5 text-sm text-primary placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-amber-500/50"
 />
 <div className="flex gap-1">
 {LOG_LEVELS.map((lvl) => (
 <button
 key={lvl.label}
 onClick={() => setLevelFilter(lvl.value)}
 className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
 levelFilter === lvl.value
 ? "bg-zinc-700 text-zinc-200"
 : "bg-card text-muted hover:text-secondary border border-theme"
 }`}
 >
 {lvl.label}
 </button>
 ))}
 </div>
 </div>

 {/* Log entries */}
 <div className="flex-1 bg-card border border-theme rounded-xl overflow-hidden">
 <div className="h-full overflow-y-auto p-3 font-mono text-xs space-y-0.5">
 {logs.length === 0 ? (
 <div className="text-dim text-center py-8">
 {search || levelFilter ? "No matching log entries" : "No log entries yet. Start the server to see logs."}
 </div>
 ) : (
 logs.map((entry, i) => (
 <div
 key={`${entry.timestamp}-${i}`}
 className="flex gap-3 hover:bg-input/50 px-2 py-0.5 rounded"
 >
 <span className="text-dim shrink-0 w-16">
 {formatTimestamp(entry.timestamp)}
 </span>
 <span className={`shrink-0 w-14 uppercase ${getLevelColor(entry.level)}`}>
 {entry.level}
 </span>
 <span className="text-secondary break-all whitespace-pre-wrap">
 {redactSensitive(entry.message)}
 </span>
 </div>
 ))
 )}
 </div>
 </div>
 </div>
 );
}
