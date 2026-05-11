import { useState, useRef, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import * as api from "../lib/api";
import type { McpTool } from "../lib/types";
import {
 extractTextResult,
 formatJson,
 generateExampleArgs,
 getMissingRequiredArgs,
 stringifyToolResult,
} from "../lib/toolSchemas";

interface Message {
 id: string;
 role: "user" | "assistant" | "tool";
 content: string;
 timestamp: number;
 isError?: boolean;
}

export function ChatPage() {
 const [messages, setMessages] = useState<Message[]>([
 {
 id: "welcome",
 role: "assistant",
 content:
 "# Welcome to MCP Workbench\n\nConnect to an MCP server from the **Servers** page, then explore tools, resources, and prompts here.\n\n## Quick Start\n1. Go to **Settings** and configure your MCP server path\n2. Start the server from **Servers**\n3. Use **Tools** to inspect and call available tools",
 timestamp: Date.now(),
 },
 ]);
 const [input, setInput] = useState("");
 const [sending, setSending] = useState(false);
 const messagesEndRef = useRef<HTMLDivElement>(null);

 useEffect(() => {
 messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
 }, [messages]);

 const addAssistantMessage = (content: string, isError = false) => {
 const assistantMsg: Message = {
 id: crypto.randomUUID(),
 role: "assistant",
 content,
 timestamp: Date.now(),
 isError,
 };
 setMessages((prev) => [...prev, assistantMsg]);
 };

 const resolveToolIntent = (text: string, tools: McpTool[]): { tool: McpTool; args: Record<string, unknown> } | null => {
 const trimmed = text.trim();
 const exact = tools.find((tool) => tool.name === trimmed);
 if (exact) return { tool: exact, args: {} };

 let parsed: unknown;
 try {
 parsed = JSON.parse(trimmed);
 } catch {
 parsed = null;
 }
 if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
 const body = parsed as Record<string, unknown>;
 const toolName = typeof body.tool === "string" ? body.tool : typeof body.name === "string" ? body.name : null;
 const tool = toolName ? tools.find((candidate) => candidate.name === toolName) : null;
 if (tool) {
 const args = body.arguments && typeof body.arguments === "object" && !Array.isArray(body.arguments)
 ? body.arguments as Record<string, unknown>
 : body.args && typeof body.args === "object" && !Array.isArray(body.args)
 ? body.args as Record<string, unknown>
 : {};
 return { tool, args };
 }
 }

 const lower = trimmed.toLowerCase();
 if (/^(list|show)\s+(all\s+)?tools?$/.test(lower) || lower.includes("available tools")) {
 const tool = tools.find((candidate) => candidate.name === "list_tools");
 return tool ? { tool, args: {} } : null;
 }
 if (lower.includes("architecture")) {
 const tool = tools.find((candidate) => candidate.name === "get_architecture");
 return tool ? { tool, args: {} } : null;
 }
 if (lower.includes("commands")) {
 const tool = tools.find((candidate) => candidate.name === "list_commands");
 return tool ? { tool, args: {} } : null;
 }
 const searchMatch = lower.match(/search(?:\s+source)?(?:\s+for)?\s+(.+)/);
 if (searchMatch?.[1]) {
 const tool = tools.find((candidate) => candidate.name === "search_source");
 return tool ? { tool, args: { pattern: searchMatch[1].trim() } } : null;
 }
 const readMatch = trimmed.match(/(?:read|show)\s+(?:file\s+)?([A-Za-z0-9_./-]+\.(?:ts|tsx|js|jsx|json|md))/i);
 if (readMatch?.[1]) {
 const tool = tools.find((candidate) => candidate.name === "read_source_file");
 return tool ? { tool, args: { path: readMatch[1] } } : null;
 }

 return null;
 };

 const handleSend = async () => {
 const text = input.trim();
 if (!text || sending) return;

 const userMsg: Message = {
 id: crypto.randomUUID(),
 role: "user",
 content: text,
 timestamp: Date.now(),
 };
 setMessages((prev) => [...prev, userMsg]);
 setInput("");
 setSending(true);

 try {
 const tools = await api.listTools();
 const intent = resolveToolIntent(text, tools);
 if (!intent) {
 const toolNames = tools.map((tool) => `\`${tool.name}\``).join(", ");
 addAssistantMessage(
 `I could not map that message to one MCP tool confidently.\n\nTry an exact tool name like \`get_architecture\`, a JSON call like:\n\n\`\`\`json\n${formatJson({ tool: "search_source", arguments: { pattern: "permission" } })}\n\`\`\`\n\nAvailable tools: ${toolNames}`
 );
 return;
 }

 const missing = getMissingRequiredArgs(intent.tool, intent.args);
 if (missing.length > 0) {
 addAssistantMessage(
 `\`${intent.tool.name}\` requires missing argument${missing.length === 1 ? "" : "s"}: ${missing.map((name) => `\`${name}\``).join(", ")}.\n\nEdit and send this JSON:\n\n\`\`\`json\n${formatJson({ tool: intent.tool.name, arguments: generateExampleArgs(intent.tool) })}\n\`\`\``
 );
 return;
 }

 const started = performance.now();
 const result = await api.callTool(intent.tool.name, intent.args);
 const durationMs = Math.round(performance.now() - started);
 addAssistantMessage(
 `Ran \`${intent.tool.name}\` in ${durationMs} ms with arguments:\n\n\`\`\`json\n${formatJson(intent.args)}\n\`\`\`\n\nResult:\n\n\`\`\`\n${extractTextResult(result)}\n\`\`\`\n\nRaw response:\n\n\`\`\`json\n${stringifyToolResult(result)}\n\`\`\``
 );
 } catch (err) {
 addAssistantMessage(`**Error**: ${err instanceof Error ? err.message : "Failed to communicate with server"}`, true);
 } finally {
 setSending(false);
 }
 };

 const handleStop = () => {
 // Placeholder — streaming is not implemented in this version.
 // In a production app, this would abort the active request.
 setSending(false);
 };

 const handleKeyDown = (e: React.KeyboardEvent) => {
 if (e.key === "Enter" && !e.shiftKey) {
 e.preventDefault();
 handleSend();
 }
 };

 return (
 <div className="flex flex-col h-full">
 {/* Messages area */}
 <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
 {messages.map((msg) => (
 <div
 key={msg.id}
 className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
 >
 <div
 className={`max-w-[75%] rounded-xl px-4 py-3 ${
 msg.role === "user"
 ? "bg-amber-600/20 border border-amber-600/30 text-primary "
 : msg.isError
 ? "bg-red-900/20 border border-red-800/30 text-red-300"
 : "bg-card/50 border border-zinc-700/50 dark:border-zinc-700/50 text-primary "
 }`}
 >
 {msg.role === "assistant" || msg.role === "user" ? (
 <div className="prose prose-invert dark:prose-invert max-w-none text-sm">
 <ReactMarkdown remarkPlugins={[remarkGfm]}>
 {msg.content}
 </ReactMarkdown>
 </div>
 ) : (
 <pre className="text-xs whitespace-pre-wrap">{msg.content}</pre>
 )}
 <div className="text-[10px] text-zinc-500 mt-1 text-right">
 {new Date(msg.timestamp).toLocaleTimeString()}
 </div>
 </div>
 </div>
 ))}
 <div ref={messagesEndRef} />
 </div>

 {/* Input area */}
 <div className="border-t border-theme px-4 py-3">
 <div className="flex gap-2 items-end">
 <textarea
 value={input}
 onChange={(e) => setInput(e.target.value)}
 onKeyDown={handleKeyDown}
 placeholder="Type a message... (Enter to send, Shift+Enter for newline)"
 aria-label="MCP chat input"
 rows={2}
 className="flex-1 bg-input border border-theme rounded-xl px-4 py-3 text-sm text-primary placeholder-zinc-500 resize-none focus:outline-none focus:ring-1 focus:ring-amber-500/50"
 />
 <div className="flex gap-1">
 {sending && (
 <button
 onClick={handleStop}
 className="px-3 py-3 rounded-xl bg-red-700 hover:bg-red-600 text-white text-sm font-medium transition-colors"
 title="Stop generating"
 >
 <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
 <rect x="6" y="6" width="12" height="12" rx="1" />
 </svg>
 </button>
 )}
 <button
 onClick={handleSend}
 disabled={!input.trim() || sending}
 aria-label="Send message"
 className="px-4 py-3 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:bg-input dark:disabled:bg-input disabled:text-zinc-600 text-white text-sm font-medium transition-colors"
 >
 {sending ? (
 <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
 ) : (
 <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
 <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14M12 5l7 7-7 7" />
 </svg>
 )}
 </button>
 </div>
 </div>
 </div>
 </div>
 );
}
