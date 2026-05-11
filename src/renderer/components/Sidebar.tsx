import { useState } from "react";
import type { Page } from "../lib/types";

interface SidebarProps {
  currentPage: Page;
  onNavigate: (page: Page) => void;
  serverRunning: boolean;
  onNewChat: () => void;
  theme: "dark" | "light";
  onToggleTheme: () => void;
}

const navItems: { page: Page; label: string; icon: string }[] = [
  { page: "chat", label: "Chat", icon: "💬" },
  { page: "servers", label: "Servers", icon: "⚡" },
  { page: "tools", label: "Test Tools", icon: "🔧" },
  { page: "resources", label: "Resources", icon: "📄" },
  { page: "prompts", label: "Prompts", icon: "📝" },
  { page: "logs", label: "Logs", icon: "📋" },
];

const PLACEHOLDER_CONVERSATIONS = [
  { id: "conv1", title: "Explore MCP tools", active: true },
  { id: "conv2", title: "Search source code", active: false },
  { id: "conv3", title: "Read architecture docs", active: false },
];

export function Sidebar({ currentPage, onNavigate, serverRunning, onNewChat, theme, onToggleTheme }: SidebarProps) {
  const [conversations] = useState(PLACEHOLDER_CONVERSATIONS);

  return (
    <aside
      className="w-[var(--sidebar-width)] bg-raised border-r border-theme flex flex-col h-full select-none"
      style={{ borderRightColor: "var(--color-border)" }}
    >
      {/* Header */}
      <div className="px-4 pt-4 pb-3 border-b border-theme">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-xs font-bold text-white shadow-sm">
            MW
          </div>
          <span className="font-semibold text-sm text-primary">MCP Workbench</span>
        </div>
      </div>

      {/* New Chat button */}
      <div className="px-3 pt-3">
        <button
          onClick={onNewChat}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-input hover:bg-hover text-secondary text-sm transition-colors"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          New Chat
        </button>
      </div>

      {/* Conversation list */}
      <div className="px-3 pt-4 pb-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-dim px-1 mb-1">
          Conversations
        </h3>
        <div className="space-y-0.5">
          {conversations.map((conv) => (
            <button
              key={conv.id}
              className={`w-full text-left px-2 py-1.5 rounded-lg text-sm truncate transition-colors ${
                conv.active
                  ? "bg-hover text-primary"
                  : "text-muted hover:text-secondary hover:bg-hover/50"
              }`}
            >
              <span className="mr-2">💬</span>
              {conv.title}
            </button>
          ))}
          <div className="text-xs text-dim px-2 pt-1 italic">
            Local conversations only
          </div>
        </div>
      </div>

      {/* Server status indicator */}
      <div className="px-4 pt-2 pb-2 border-t border-theme">
        <div className="flex items-center gap-2 text-xs">
          <span
            className={`inline-block w-2 h-2 rounded-full ${
              serverRunning
                ? "bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.5)]"
                : "bg-zinc-600"
            }`}
          />
          <span className="text-muted">
            {serverRunning ? "Server Connected" : "Server Offline"}
          </span>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-2 space-y-1 overflow-y-auto">
        {navItems.map(({ page, label, icon }) => (
          <button
            key={page}
            onClick={() => onNavigate(page)}
            className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
              currentPage === page
                ? "bg-hover text-primary font-medium"
                : "text-muted hover:text-secondary hover:bg-hover/50"
            }`}
          >
            <span className="text-base">{icon}</span>
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {/* Settings + Theme toggle */}
      <div className="px-3 pb-3 border-t border-theme pt-2 space-y-1">
        <button
          onClick={() => onNavigate("settings")}
          className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
            currentPage === "settings"
              ? "bg-hover text-primary font-medium"
              : "text-muted hover:text-secondary hover:bg-hover/50"
          }`}
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round"
              d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          Settings
        </button>
        <button
          onClick={onToggleTheme}
          className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-muted hover:text-secondary hover:bg-hover/50 transition-colors"
        >
          <span className="text-base">{theme === "dark" ? "☀️" : "🌙"}</span>
          <span>{theme === "dark" ? "Light Mode" : "Dark Mode"}</span>
        </button>
      </div>
    </aside>
  );
}
