export interface McpTool {
 name: string;
 description?: string;
 inputSchema?: Record<string, unknown>;
}

export interface McpResource {
 uri: string;
 name: string;
 description?: string;
 mimeType?: string;
}

export interface McpResourceTemplate {
 uriTemplate: string;
 name: string;
 description?: string;
 mimeType?: string;
}

export interface McpPrompt {
 name: string;
 description?: string;
 arguments?: { name: string; description?: string; required?: boolean }[];
}

export interface McpResourceContent {
 uri: string;
 mimeType?: string;
 text?: string;
 blob?: string;
}

export interface LogEntry {
 timestamp: number;
 level: string;
 message: string;
}

export interface ServerConfig {
 command?: string;
 args?: string[];
 cwd?: string;
 env?: Record<string, string>;
 transport?: "stdio" | "http";
 httpEndpoint?: string;
 httpTimeout?: number;
 baseUrl?: string;
 timeout?: number;
}

export interface YoutubeStatus {
 serverRunning: boolean;
 serverInitialized: boolean;
 youtubeApiKeyConfigured: boolean;
 ytdlpBin: string;
 ytdlpAvailable: boolean;
 downloadsEnabled: boolean;
 downloadsDir: string;
}

export type Page =
 | "chat"
 | "servers"
 | "tools"
 | "resources"
 | "prompts"
 | "logs"
 | "settings";
