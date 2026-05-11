import { useState, useCallback, useEffect } from "react";
import { Sidebar } from "./components/Sidebar";
import { ChatPage } from "./pages/ChatPage";
import { ServersPage } from "./pages/ServersPage";
import { ToolsPage } from "./pages/ToolsPage";
import { ResourcesPage } from "./pages/ResourcesPage";
import { PromptsPage } from "./pages/PromptsPage";
import { LogsPage } from "./pages/LogsPage";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { SettingsPage } from "./pages/SettingsPage";
import { useServerStatus, useSettings } from "./hooks/useMcp";
import type { Page } from "./lib/types";

function getInitialTheme(): "dark" | "light" {
  try {
    const stored = localStorage.getItem("mcp-workbench-theme");
    if (stored === "light" || stored === "dark") return stored;
  } catch {}
  return "dark";
}

export function App() {
  const { running } = useServerStatus();
  const { config, setConfig } = useSettings();
  const [currentPage, setCurrentPage] = useState<Page>("chat");
  const [showNewChat, setShowNewChat] = useState(0);
  const [theme, setTheme] = useState<"dark" | "light">(getInitialTheme);

  // Apply theme class to <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove("dark", "light");
    root.classList.add(theme);
    localStorage.setItem("mcp-workbench-theme", theme);
  }, [theme]);

  const handleToggleTheme = useCallback(() => {
    setTheme((t) => (t === "dark" ? "light" : "dark"));
  }, []);

  const handleNavigate = useCallback((page: Page) => {
    setCurrentPage(page);
  }, []);

  const handleNewChat = useCallback(() => {
    setCurrentPage("chat");
    setShowNewChat((n) => n + 1);
  }, []);

  const renderPage = () => {
    switch (currentPage) {
      case "chat":
        return <ChatPage key={showNewChat} />;
      case "servers":
        return <ServersPage config={config} />;
      case "tools":
        return <ToolsPage serverRunning={running} />;
      case "resources":
        return <ResourcesPage serverRunning={running} />;
      case "prompts":
        return <PromptsPage serverRunning={running} />;
      case "logs":
        return <ErrorBoundary><LogsPage /></ErrorBoundary>;
      case "settings":
        return (
          <SettingsPage
            config={config}
            onConfigChange={setConfig}
            theme={theme}
            onToggleTheme={handleToggleTheme}
          />
        );
      default:
        return <ChatPage key={showNewChat} />;
    }
  };

  return (
    <div className="h-screen w-screen flex overflow-hidden bg-base">
      <Sidebar
        currentPage={currentPage}
        onNavigate={handleNavigate}
        serverRunning={running}
        onNewChat={handleNewChat}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />
      <main className="flex-1 flex flex-col min-w-0 text-primary">
        {renderPage()}
      </main>
    </div>
  );
}
