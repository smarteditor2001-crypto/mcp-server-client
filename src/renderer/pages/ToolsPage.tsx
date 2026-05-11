import { useState, useCallback, useMemo } from "react";
import { useTools } from "../hooks/useMcp";
import * as api from "../lib/api";
import {
 extractTextResult,
 formatJson,
 generateExampleArgs,
 stringifyToolResult,
} from "../lib/toolSchemas";
import type { YoutubeStatus } from "../lib/types";

interface ToolResult {
 name: string;
 args: Record<string, unknown>;
 result: unknown;
 rawRequest: unknown;
 rawResponse: unknown;
 timestamp: number;
 durationMs: number;
 isError?: boolean;
 errorMessage?: string;
}

export function ToolsPage({ serverRunning }: { serverRunning: boolean }) {
 const { tools, loading, error, refresh } = useTools(serverRunning);
 const [selectedTool, setSelectedTool] = useState<string | null>(null);
 const [jsonInput, setJsonInput] = useState("{}");
 const [jsonError, setJsonError] = useState<string | null>(null);
 const [executing, setExecuting] = useState(false);
 const [results, setResults] = useState<ToolResult[]>([]);
 const [copied, setCopied] = useState(false);
 const [showYoutubeOnly, setShowYoutubeOnly] = useState(true);
 const [status, setStatus] = useState<YoutubeStatus | null>(null);
 const [smokeResult, setSmokeResult] = useState<string | null>(null);
 const [smokeRunning, setSmokeRunning] = useState(false);

 const youtubeTools = useMemo(() => tools.filter((tool) => tool.name.startsWith("youtube_")), [tools]);
 const visibleTools = showYoutubeOnly ? youtubeTools : tools;
 const selectedToolDef = tools.find((t) => t.name === selectedTool);
 const latestResult = results.find((result) => result.name === selectedTool);
 const latestOutputText = latestResult ? extractTextResult(latestResult.result) : "";

 const handleToolSelect = (name: string) => {
 setSelectedTool(name);
 const tool = tools.find((candidate) => candidate.name === name);
 setJsonInput(formatJson(tool ? generateExampleArgs(tool) : {}));
 setJsonError(null);
 setCopied(false);
 };

 const handleStatus = useCallback(async () => {
 try {
 setStatus(await api.youtubeStatus());
 } catch (err) {
 setSmokeResult(err instanceof Error ? err.message : "Unable to read YouTube status");
 }
 }, []);

 const handleSmokeTest = useCallback(async () => {
 setSmokeRunning(true);
 setSmokeResult(null);
 try {
 const listed = await api.listTools();
 const names = new Set(listed.map((tool) => tool.name));
 const required = [
 "youtube_parse_url", "youtube_extract_video_id", "youtube_get_video_metadata",
 "youtube_get_video_summary", "youtube_get_video_stats", "youtube_search_videos",
 "youtube_get_transcript", "youtube_list_subtitle_languages", "youtube_get_subtitles_vtt",
 "youtube_get_thumbnails", "youtube_get_channel_metadata", "youtube_get_channel_recent_videos",
 "youtube_analyze_channel_performance", "youtube_compare_channels", "youtube_find_outlier_videos",
 "youtube_research_niche", "youtube_generate_video_ideas_from_niche", "youtube_find_similar_channels",
 "youtube_detect_shorts", "youtube_analyze_shorts_channel", "youtube_get_video_comments",
 "youtube_analyze_comment_sentiment", "youtube_estimate_video_revenue", "youtube_estimate_channel_revenue",
 "youtube_check_monetization_signals", "youtube_build_channel_strategy_report", "youtube_build_competitor_report",
 "youtube_build_niche_dashboard", "youtube_download_thumbnail", "youtube_download_video", "youtube_download_audio",
 ];
 const missing = required.filter((name) => !names.has(name));
 if (missing.length > 0) {
 setSmokeResult(`Failed: missing ${missing.length} YouTube tools: ${missing.join(", ")}`);
 return;
 }
 const calls = [
 await api.callTool("youtube_parse_url", { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" }),
 await api.callTool("youtube_extract_video_id", { input: "https://youtu.be/dQw4w9WgXcQ" }),
 await api.callTool("youtube_get_thumbnails", { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" }),
 ];
 for (const result of calls) {
 const parsed = JSON.parse(extractTextResult(result));
 if (!parsed.success) throw new Error(parsed.error?.message ?? "Safe smoke call failed");
 }
 setSmokeResult(`Passed: ${required.length} YouTube tools listed and safe local calls succeeded.`);
 } catch (err) {
 setSmokeResult(err instanceof Error ? `Failed: ${err.message}` : "Smoke test failed");
 } finally {
 setSmokeRunning(false);
 }
 }, []);

 const handleRun = useCallback(async () => {
 if (!selectedTool) return;

 // Validate JSON
 let parsed: Record<string, unknown>;
 try {
 parsed = JSON.parse(jsonInput);
 if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
 throw new Error("Input must be a JSON object");
 }
 } catch (err) {
 setJsonError(err instanceof Error ? err.message : "Invalid JSON");
 return;
 }
 setJsonError(null);
 setExecuting(true);
 const rawRequest = {
 jsonrpc: "2.0",
 method: "tools/call",
 params: {
 name: selectedTool,
 arguments: parsed,
 },
 };
 const started = performance.now();

 try {
 const result = await api.callTool(selectedTool, parsed);
 const durationMs = Math.round(performance.now() - started);
 setResults((prev) => [
 {
 name: selectedTool,
 args: parsed,
 result,
 rawRequest,
 rawResponse: result,
 timestamp: Date.now(),
 durationMs,
 },
 ...prev.slice(0, 49),
 ]);
 } catch (err) {
 const durationMs = Math.round(performance.now() - started);
 const errorMessage = err instanceof Error ? err.message : "Unknown error";
 setResults((prev) => [
 {
 name: selectedTool,
 args: parsed,
 result: { error: errorMessage },
 rawRequest,
 rawResponse: { error: errorMessage },
 timestamp: Date.now(),
 durationMs,
 isError: true,
 errorMessage,
 },
 ...prev.slice(0, 49),
 ]);
 } finally {
 setExecuting(false);
 }
 }, [selectedTool, jsonInput]);

 const handleCopy = async () => {
 if (!latestResult) return;
 await navigator.clipboard.writeText(latestOutputText);
 setCopied(true);
 setTimeout(() => setCopied(false), 1500);
 };

 return (
 <div className="p-6 h-full flex gap-6 overflow-hidden">
 {/* Tool list */}
 <div className="w-72 flex-shrink-0 flex flex-col">
 <div className="flex items-center justify-between mb-3">
 <h1 className="text-sm font-medium text-secondary">Test Tools</h1>
 <button
 onClick={refresh}
 className="text-xs text-muted hover:text-secondary transition-colors"
 aria-label="Refresh available tools"
	 >
	 Refresh
	 </button>
	 </div>

 <div className="mb-3 rounded-lg border border-theme bg-card p-3 space-y-3">
 <div className="flex items-center justify-between gap-3">
 <span className="text-xs font-medium text-secondary">YouTube MCP</span>
 <button
 onClick={() => setShowYoutubeOnly((value) => !value)}
 className="text-xs text-muted hover:text-secondary transition-colors"
 type="button"
 >
 {showYoutubeOnly ? "Show all" : "YouTube only"}
 </button>
 </div>
 <div className="flex gap-2">
 <button
 onClick={handleStatus}
 className="flex-1 rounded-md bg-input px-2 py-1.5 text-xs text-secondary hover:bg-hover"
 type="button"
 >
 Status
 </button>
 <button
 onClick={handleSmokeTest}
 disabled={!serverRunning || smokeRunning}
 className="flex-1 rounded-md bg-amber-600 px-2 py-1.5 text-xs font-medium text-white hover:bg-amber-500 disabled:bg-input disabled:text-dim"
 type="button"
 >
 {smokeRunning ? "Testing" : "Smoke"}
 </button>
 </div>
 {status && (
 <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
 <dt className="text-muted">API key</dt><dd className="text-secondary">{status.youtubeApiKeyConfigured ? "configured" : "missing"}</dd>
 <dt className="text-muted">yt-dlp</dt><dd className="text-secondary">{status.ytdlpAvailable ? "available" : "missing"}</dd>
 <dt className="text-muted">Downloads</dt><dd className="text-secondary">{status.downloadsEnabled ? "enabled" : "disabled"}</dd>
 <dt className="text-muted">Server</dt><dd className="text-secondary">{status.serverInitialized ? "ready" : "not ready"}</dd>
 </dl>
 )}
 {smokeResult && (
 <div className={`rounded-md border px-2 py-1.5 text-[11px] ${smokeResult.startsWith("Passed") ? "border-emerald-900/50 bg-emerald-950/20 text-emerald-300" : "border-red-900/50 bg-red-950/20 text-red-300"}`}>
 {smokeResult}
 </div>
 )}
 </div>

 {loading && (
 <div className="text-sm text-muted py-4 text-center">Loading tools...</div>
 )}
 {error && (
 <div className="text-sm text-red-400 py-4 text-center">{error}</div>
 )}
	 {!loading && !error && visibleTools.length === 0 && (
 <div className="text-sm text-muted py-4 text-center">
 {serverRunning ? "No tools found" : "Start the server to see tools"}
 </div>
 )}

 <div className="flex-1 overflow-y-auto space-y-1">
	 {visibleTools.map((tool) => (
 <button
 key={tool.name}
 onClick={() => handleToolSelect(tool.name)}
 aria-pressed={selectedTool === tool.name}
 className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors ${
 selectedTool === tool.name
 ? "bg-input text-primary border border-theme-light"
 : "text-muted hover:text-zinc-200 hover:bg-input/50 border border-transparent"
 }`}
 >
 <div className="font-medium">{tool.name}</div>
 {tool.description && (
 <div className="text-xs text-muted mt-0.5 line-clamp-2">{tool.description}</div>
 )}
 </button>
 ))}
 </div>
 </div>

 {/* Tool detail */}
 <div className="flex-1 flex flex-col overflow-hidden min-w-0">
 {!selectedTool ? (
 <div className="flex items-center justify-center h-full text-dim text-sm">
 Select a tool to inspect and run against the connected MCP server
 </div>
 ) : selectedToolDef ? (
 <div className="flex flex-col h-full gap-4 min-h-0">
 {/* Tool info */}
 <div className="bg-card border border-theme rounded-xl p-4 space-y-2">
 <h2 className="text-base font-medium text-primary">{selectedToolDef.name}</h2>
 {selectedToolDef.description && (
 <p className="text-sm text-muted">{selectedToolDef.description}</p>
 )}
 {selectedToolDef.inputSchema && (
 <div className="mt-2">
 <p className="text-xs text-muted mb-1">Input Schema</p>
 <pre className="bg-base border border-theme rounded-lg p-3 text-xs text-muted overflow-x-auto max-h-40 overflow-y-auto">
 {JSON.stringify(selectedToolDef.inputSchema, null, 2)}
 </pre>
 </div>
 )}
 </div>

 {/* JSON input */}
 <div className="flex flex-col">
 <div className="flex items-center justify-between mb-1">
 <label className="text-xs text-muted" htmlFor="tool-arguments-json">Arguments (JSON)</label>
 <button
 onClick={() => setJsonInput(formatJson(generateExampleArgs(selectedToolDef)))}
 className="text-xs text-muted hover:text-secondary transition-colors"
 type="button"
 >
 Reset example
 </button>
 </div>
 <textarea
 id="tool-arguments-json"
 value={jsonInput}
 onChange={(e) => {
 setJsonInput(e.target.value);
 setJsonError(null);
 }}
 className="h-28 bg-card border border-theme rounded-xl px-4 py-3 text-sm font-mono text-secondary resize-none focus:outline-none focus:ring-1 focus:ring-amber-500/50"
 spellCheck={false}
 aria-invalid={jsonError ? "true" : "false"}
 />
 {jsonError && (
 <p className="text-xs text-red-400 mt-1">{jsonError}</p>
 )}
 </div>

 {/* Run button */}
 <div className="flex items-center gap-3">
 <button
 onClick={handleRun}
 disabled={executing}
 className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:bg-input disabled:text-dim text-white text-sm font-medium transition-colors"
 >
 {executing ? "Running..." : "Run Tool"}
 </button>
 {latestResult && (
 <span className="text-xs text-muted">
 Last run: {latestResult.durationMs} ms
 </span>
 )}
 </div>

 {/* Results */}
 {latestResult && (
 <div className="grid grid-cols-2 gap-4 flex-1 min-h-0">
 <div className="bg-card border border-theme rounded-xl p-4 space-y-2 min-h-0 overflow-y-auto">
 <div className="flex items-center justify-between">
 <span className="text-xs text-muted">
 Output ({new Date(latestResult.timestamp).toLocaleTimeString()}, {latestResult.durationMs} ms)
 </span>
 <button
 onClick={handleCopy}
 className="text-xs text-muted hover:text-secondary transition-colors"
 type="button"
 >
 {copied ? "Copied" : "Copy result"}
 </button>
 {latestResult.isError && (
 <span className="text-xs text-red-400">Error</span>
 )}
 </div>
 {latestResult.isError && (
 <div className="rounded-lg border border-red-800/30 bg-red-900/20 px-3 py-2 text-xs text-red-300">
 <div className="font-semibold">Tool failed: {latestResult.name}</div>
 <div className="mt-1">Arguments: <code>{formatJson(latestResult.args)}</code></div>
 <div className="mt-1">{latestResult.errorMessage}</div>
 </div>
 )}
 <pre
 className={`text-xs whitespace-pre-wrap break-words ${
 latestResult.isError ? "text-red-300" : "text-secondary"
 }`}
 >
 {latestOutputText}
 </pre>
 </div>
 <div className="bg-card border border-theme rounded-xl p-4 space-y-3 min-h-0 overflow-y-auto">
 <div>
 <p className="text-xs text-muted mb-1">Raw Request</p>
 <pre className="text-xs font-mono text-secondary overflow-x-auto bg-base border border-theme rounded-lg p-3">
 {formatJson(latestResult.rawRequest)}
 </pre>
 </div>
 <div>
 <p className="text-xs text-muted mb-1">Raw Response</p>
 <pre className="text-xs font-mono text-secondary overflow-x-auto bg-base border border-theme rounded-lg p-3">
 {stringifyToolResult(latestResult.rawResponse)}
 </pre>
 </div>
 </div>
 </div>
 )}
 </div>
 ) : (
 <div className="text-sm text-muted">Tool definition not found</div>
 )}
 </div>
 </div>
 );
}
