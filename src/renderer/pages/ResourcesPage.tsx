import { useState, useCallback } from "react";
import { useResources } from "../hooks/useMcp";
import * as api from "../lib/api";
import type { McpResourceContent } from "../lib/types";

export function ResourcesPage({ serverRunning }: { serverRunning: boolean }) {
 const { resources, templates, loading, error, refresh } = useResources(serverRunning);
 const [selectedUri, setSelectedUri] = useState<string | null>(null);
 const [content, setContent] = useState<McpResourceContent[] | null>(null);
 const [reading, setReading] = useState(false);
 const [readError, setReadError] = useState<string | null>(null);

 const handleRead = useCallback(async (uri: string) => {
 setSelectedUri(uri);
 setReading(true);
 setReadError(null);
 try {
 const result = await api.readResource(uri);
 setContent(result);
 } catch (err) {
 setReadError(err instanceof Error ? err.message : "Failed to read resource");
 setContent(null);
 } finally {
 setReading(false);
 }
 }, []);

 // Resources are shown separately from templates below
 

 return (
 <div className="p-6 h-full flex gap-6 overflow-hidden">
 {/* Resource list */}
 <div className="w-72 flex-shrink-0 flex flex-col">
 <div className="flex items-center justify-between mb-3">
 <h2 className="text-sm font-medium text-secondary">Resources</h2>
 <button onClick={refresh} className="text-xs text-muted hover:text-secondary transition-colors">
 Refresh
 </button>
 </div>

 {loading && <div className="text-sm text-muted py-4 text-center">Loading resources...</div>}
 {error && <div className="text-sm text-red-400 py-4 text-center">{error}</div>}
 {!loading && !error && resources.length === 0 && templates.length === 0 && (
 <div className="text-sm text-muted py-4 text-center">
 {serverRunning ? "No resources found" : "Start the server to see resources"}
 </div>
 )}

 <div className="flex-1 overflow-y-auto space-y-1">
 {resources.map((r) => (
 <button
 key={r.uri}
 onClick={() => handleRead(r.uri)}
 className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors ${
 selectedUri === r.uri
 ? "bg-input text-primary border border-zinc-700"
 : "text-muted hover:text-zinc-200 hover:bg-input/50 border border-transparent"
 }`}
 >
 <div className="font-medium truncate">{r.name}</div>
 {r.description && (
 <div className="text-xs text-muted mt-0.5 line-clamp-2">{r.description}</div>
 )}
 <div className="text-[10px] text-dim mt-0.5 font-mono truncate">{r.uri}</div>
 </button>
 ))}
 {/* Templates section */}
 {templates.length > 0 && (
 <>
 <div className="text-[11px] font-semibold uppercase tracking-wider text-dim px-2 pt-3 pb-1">
 Templates
 </div>
 {templates.map((t) => (
 <div
 key={t.uriTemplate}
 className="px-3 py-2 rounded-lg text-sm text-muted border border-dashed border-zinc-700/50"
 title="Cannot read template resources directly — expand the URI template first"
 >
 <div className="font-medium truncate text-muted">{t.name}</div>
 {t.description && (
 <div className="text-xs text-dim mt-0.5 line-clamp-2">{t.description}</div>
 )}
 <div className="text-[10px] text-dim mt-0.5 font-mono truncate">{t.uriTemplate}</div>
 </div>
 ))}
 </>
 )}
 </div>
 </div>

 {/* Content viewer */}
 <div className="flex-1 flex flex-col min-h-0">
 {!selectedUri ? (
 <div className="flex items-center justify-center h-full text-dim text-sm">
 Select a resource to view its content
 </div>
 ) : reading ? (
 <div className="flex items-center justify-center h-full text-muted text-sm">
 Reading resource...
 </div>
 ) : readError ? (
 <div className="bg-red-900/20 border border-red-800/30 rounded-xl p-4 text-sm text-red-300">
 {readError}
 </div>
 ) : content ? (
 <div className="space-y-3 overflow-y-auto">
 {content.map((c, i) => (
 <div key={i} className="bg-card border border-theme rounded-xl p-4 space-y-2">
 <div className="flex items-center gap-2 text-xs text-muted">
 <span className="font-mono">{c.uri}</span>
 {c.mimeType && <span className="bg-input px-2 py-0.5 rounded">{c.mimeType}</span>}
 </div>
 {c.text !== undefined && (
 <pre className="text-sm text-secondary font-mono whitespace-pre-wrap overflow-x-auto max-h-[60vh]">
 {sanitizeContent(c.text)}
 </pre>
 )}
 </div>
 ))}
 </div>
 ) : null}
 </div>
 </div>
 );
}

/** Simple sanitization — remove potential HTML/script injection from resource content */
function sanitizeContent(text: string): string {
 return text
 .replace(/</g, "&lt;")
 .replace(/>/g, "&gt;");
}
