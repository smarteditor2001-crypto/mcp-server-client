/**
 * MCP Workbench — Electron main process entry point.
 *
 * Creates the BrowserWindow with strict security settings and registers IPC handlers.
 */

import { app, BrowserWindow, shell } from "electron";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerIpcHandlers } from "./ipc.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isDev = process.env.NODE_ENV === "development" || process.env.VITE_DEV_SERVER_URL !== undefined;
const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL ?? "http://localhost:5173";

// ---------------------------------------------------------------------------
// Window creation
// ---------------------------------------------------------------------------

// Production CSP header — stricter than HTML meta tag (for session-level enforcement)
const PRODUCTION_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "form-action 'none'",
  "base-uri 'self'",
].join("; ");

let mainWindow: BrowserWindow | null = null;

async function createWindow(): Promise<void> {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: "MCP Workbench",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "..", "preload", "index.cjs"),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true, // preload works with contextBridge in sandbox mode
      webSecurity: true,
    },
  });

  // Enforce CSP at the session level (overrides HTML meta tag in production)
  if (!isDev) {
    mainWindow.webContents.session.webRequest.onHeadersReceived((details, callback) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          "content-security-policy": [PRODUCTION_CSP],
        },
      });
    });
  }

  // Register IPC handlers before loading the window
  registerIpcHandlers(mainWindow);

  // Open external links in the default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  // Show window when ready
  mainWindow.once("ready-to-show", () => {
    mainWindow?.show();
  });

  // Load the renderer
  if (isDev) {
    // Retry loading dev URL — Vite server may not be ready yet
    const maxRetries = 15;
    for (let i = 0; i < maxRetries; i++) {
      try {
        await mainWindow.loadURL(VITE_DEV_SERVER_URL);
        break;
      } catch {
        if (i < maxRetries - 1) {
          await new Promise((r) => setTimeout(r, 500));
        } else {
          // Fall back to production HTML if Vite never responds
          await mainWindow.loadFile(path.join(__dirname, "..", "renderer", "index.html"));
        }
      }
    }
    mainWindow.webContents.openDevTools({ mode: "bottom" });
  } else {
    await mainWindow.loadFile(path.join(__dirname, "..", "renderer", "index.html"));
  }
}

// ---------------------------------------------------------------------------
// App lifecycle
// ---------------------------------------------------------------------------

app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  // Clean up MCP client on exit
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", async () => {
  const { getClient, getHttpClient } = await import("./mcpClient.js");
  // Stop STDIO client if running
  const stdioClient = getClient();
  if (stdioClient.isRunning) {
    await stdioClient.stop();
  }
  // Stop HTTP client if running
  const httpClient = getHttpClient();
  if (httpClient.isRunning) {
    await httpClient.stop();
  }
});
