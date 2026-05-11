import { useState, useCallback } from "react";
import { usePrompts } from "../hooks/useMcp";
import * as api from "../lib/api";
import type { McpPrompt } from "../lib/types";

export function PromptsPage({ serverRunning }: { serverRunning: boolean }) {
 const { prompts, loading, error, refresh } = usePrompts(serverRunning);
 const [selectedPrompt, setSelectedPrompt] = useState<string | null>(null);
 const [promptResult, setPromptResult] = useState<string | null>(null);
 const [executing, setExecuting] = useState(false);
 const [execError, setExecError] = useState<string | null>(null);

 const selectedPromptDef = prompts.find((p) => p.name === selectedPrompt);

 const handleGetPrompt = useCallback(async (name: string) => {
 setSelectedPrompt(name);
 setExecuting(true);
 setExecError(null);
 setPromptResult(null);

 try {
 const result = await api.getPrompt(name);
 setPromptResult(JSON.stringify(result, null, 2));
 } catch (err) {
 setExecError(err instanceof Error ? err.message : "Failed to get prompt");
 } finally {
 setExecuting(false);
 }
 }, []);

 return (
 <div className="p-6 h-full flex gap-6 overflow-hidden">
 {/* Prompt list */}
 <div className="w-72 flex-shrink-0 flex flex-col">
 <div className="flex items-center justify-between mb-3">
 <h2 className="text-sm font-medium text-secondary">Prompts</h2>
 <button onClick={refresh} className="text-xs text-muted hover:text-secondary transition-colors">
 Refresh
 </button>
 </div>

 {loading && <div className="text-sm text-muted py-4 text-center">Loading prompts...</div>}
 {error && <div className="text-sm text-red-400 py-4 text-center">{error}</div>}
 {!loading && !error && prompts.length === 0 && (
 <div className="text-sm text-muted py-4 text-center">
 {serverRunning ? "No prompts found" : "Start the server to see prompts"}
 </div>
 )}

 <div className="flex-1 overflow-y-auto space-y-1">
 {prompts.map((prompt) => (
 <button
 key={prompt.name}
 onClick={() => handleGetPrompt(prompt.name)}
 className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors ${
 selectedPrompt === prompt.name
 ? "bg-input text-primary border border-zinc-700"
 : "text-muted hover:text-zinc-200 hover:bg-input/50 border border-transparent"
 }`}
 >
 <div className="font-medium">{prompt.name}</div>
 {prompt.description && (
 <div className="text-xs text-muted mt-0.5 line-clamp-2">{prompt.description}</div>
 )}
 </button>
 ))}
 </div>
 </div>

 {/* Detail */}
 <div className="flex-1 overflow-y-auto">
 {!selectedPrompt ? (
 <div className="flex items-center justify-center h-full text-dim text-sm">
 Select a prompt to view
 </div>
 ) : executing ? (
 <div className="flex items-center justify-center h-full text-muted text-sm">
 Loading prompt...
 </div>
 ) : execError ? (
 <div className="bg-red-900/20 border border-red-800/30 rounded-xl p-4 text-sm text-red-300">
 {execError}
 </div>
 ) : selectedPromptDef ? (
 <div className="space-y-4">
 <div className="bg-card border border-theme rounded-xl p-4 space-y-2">
 <h3 className="text-base font-medium text-primary">{selectedPromptDef.name}</h3>
 {selectedPromptDef.description && (
 <p className="text-sm text-muted">{selectedPromptDef.description}</p>
 )}
 {selectedPromptDef.arguments && selectedPromptDef.arguments.length > 0 && (
 <div className="mt-2">
 <p className="text-xs text-muted mb-1">Arguments:</p>
 <div className="space-y-1">
 {selectedPromptDef.arguments.map((arg) => (
 <div key={arg.name} className="flex items-center gap-2 text-xs">
 <span className="font-mono text-secondary">{arg.name}</span>
 {arg.required && <span className="text-amber-500">required</span>}
 {arg.description && (
 <span className="text-muted">— {arg.description}</span>
 )}
 </div>
 ))}
 </div>
 </div>
 )}
 </div>

 {promptResult && (
 <div className="bg-card border border-theme rounded-xl p-4 space-y-2">
 <p className="text-xs text-muted">Result:</p>
 <pre className="text-sm text-secondary font-mono whitespace-pre-wrap overflow-x-auto max-h-[60vh]">
 {promptResult}
 </pre>
 </div>
 )}
 </div>
 ) : (
 <div className="text-sm text-muted">Prompt definition not found</div>
 )}
 </div>
 </div>
 );
}
