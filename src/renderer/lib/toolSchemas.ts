import type { McpTool } from "./types";

type JsonSchema = Record<string, unknown>;

const TOOL_EXAMPLE_OVERRIDES: Record<string, Record<string, unknown>> = {
  get_architecture: {},
  list_tools: {},
  list_commands: {},
  read_source_file: { path: "main.tsx" },
  search_source: { pattern: "permission", maxResults: 20 },
  list_directory: { path: "." },
  get_tool_source: { toolName: "BashTool" },
  get_command_source: { commandName: "review" },
  youtube_parse_url: { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" },
  youtube_extract_video_id: { input: "https://youtu.be/dQw4w9WgXcQ" },
  youtube_get_video_metadata: { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" },
  youtube_get_video_summary: { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" },
  youtube_get_video_stats: { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" },
  youtube_search_videos: { query: "AI tools for business", maxResults: 10, order: "relevance", duration: "any", responseFormat: "json" },
  youtube_get_transcript: { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", language: "en", includeTimestamps: false, enableParagraphs: false, maxChars: 50000 },
  youtube_list_subtitle_languages: { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" },
  youtube_get_subtitles_vtt: { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", language: "en" },
  youtube_get_thumbnails: { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" },
  youtube_get_channel_metadata: { channelUrlOrId: "https://www.youtube.com/@YouTube" },
  youtube_get_channel_recent_videos: { channelUrlOrId: "https://www.youtube.com/@YouTube", maxResults: 10, order: "date" },
  youtube_analyze_channel_performance: { channelUrlOrId: "https://www.youtube.com/@YouTube", sampleSize: 30 },
  youtube_compare_channels: { channels: ["https://www.youtube.com/@YouTube", "https://www.youtube.com/@Google"], sampleSize: 20 },
  youtube_find_outlier_videos: { query: "AI tools for business", maxResults: 20, minViews: 10000, maxSubscribers: 500000, publishedWithinDays: 365 },
  youtube_research_niche: { niche: "AI tools for business", maxVideos: 25, maxChannels: 10, publishedWithinDays: 365, responseFormat: "json" },
  youtube_generate_video_ideas_from_niche: { niche: "AI tools for business", count: 10, style: "mixed" },
  youtube_find_similar_channels: { channelUrlOrId: "https://www.youtube.com/@YouTube", maxResults: 10 },
  youtube_detect_shorts: { url: "https://www.youtube.com/shorts/dQw4w9WgXcQ" },
  youtube_analyze_shorts_channel: { channelUrlOrId: "https://www.youtube.com/@YouTube", sampleSize: 50 },
  youtube_get_video_comments: { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", maxResults: 50, order: "relevance" },
  youtube_analyze_comment_sentiment: { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", maxComments: 100 },
  youtube_estimate_video_revenue: { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", rpmLow: 1, rpmHigh: 5 },
  youtube_estimate_channel_revenue: { channelUrlOrId: "https://www.youtube.com/@YouTube", rpmLow: 1, rpmHigh: 5, sampleSize: 30 },
  youtube_check_monetization_signals: { channelUrlOrId: "https://www.youtube.com/@YouTube" },
  youtube_build_channel_strategy_report: { channelUrlOrId: "https://www.youtube.com/@YouTube", sampleSize: 30, responseFormat: "markdown" },
  youtube_build_competitor_report: { channels: ["https://www.youtube.com/@YouTube", "https://www.youtube.com/@Google"], sampleSize: 20, responseFormat: "markdown" },
  youtube_build_niche_dashboard: { niche: "AI tools for business", maxVideos: 30, maxChannels: 10 },
  youtube_download_thumbnail: { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", quality: "maxres" },
  youtube_download_video: { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", resolution: "720p" },
  youtube_download_audio: { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", format: "m4a" },
  youtube_collect_reusable_cinematic_videos: {
    outputFolderName: "al_mutanabbi_cinematic_videos",
    maxDownloadsPerCategory: 1,
    maxSearchResultsPerTerm: 3,
    maxCandidatesPerCategory: 8,
    maxDurationSeconds: 900,
    resolution: "1080p",
    replaceExistingCategoryIds: [],
    confirmDownloads: false,
    dryRun: true,
  },
};

export function getRequiredProperties(schema: unknown): string[] {
  if (!schema || typeof schema !== "object") return [];
  const required = (schema as JsonSchema).required;
  return Array.isArray(required)
    ? required.filter((name): name is string => typeof name === "string")
    : [];
}

export function getMissingRequiredArgs(tool: McpTool, args: Record<string, unknown>): string[] {
  return getRequiredProperties(tool.inputSchema).filter((name) => {
    const value = args[name];
    return value === undefined || value === null || value === "";
  });
}

function exampleValueForSchema(schema: unknown, propertyName: string): unknown {
  if (!schema || typeof schema !== "object") return exampleValueForName(propertyName);
  const s = schema as JsonSchema;

  if (Array.isArray(s.enum) && s.enum.length > 0) return s.enum[0];
  if (typeof s.default !== "undefined") return s.default;
  if (Array.isArray(s.examples) && s.examples.length > 0) return s.examples[0];

  switch (s.type) {
    case "number":
    case "integer":
      return propertyName.toLowerCase().includes("max") ? 20 : 1;
    case "boolean":
      return false;
    case "array":
      return [];
    case "object":
      return {};
    case "string":
    default:
      return exampleValueForName(propertyName);
  }
}

function exampleValueForName(propertyName: string): string {
  const name = propertyName.toLowerCase();
  if (name.includes("pattern") || name.includes("query")) return "permission";
  if (name === "url") return "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
  if (name.includes("channel")) return "https://www.youtube.com/@YouTube";
  if (name.includes("niche")) return "AI tools for business";
  if (name.includes("path")) return name.includes("dir") ? "." : "main.tsx";
  if (name.includes("tool")) return "BashTool";
  if (name.includes("command")) return "review";
  if (name.includes("file")) return "index.ts";
  return "...";
}

export function generateExampleArgs(tool: McpTool): Record<string, unknown> {
  if (TOOL_EXAMPLE_OVERRIDES[tool.name]) {
    return { ...TOOL_EXAMPLE_OVERRIDES[tool.name] };
  }

  const schema = tool.inputSchema;
  if (!schema || typeof schema !== "object") return {};

  const properties = (schema as JsonSchema).properties;
  if (!properties || typeof properties !== "object" || Array.isArray(properties)) return {};

  const required = new Set(getRequiredProperties(schema));
  const example: Record<string, unknown> = {};
  for (const [name, propertySchema] of Object.entries(properties as Record<string, unknown>)) {
    if (required.has(name)) {
      example[name] = exampleValueForSchema(propertySchema, name);
    }
  }

  return example;
}

export function formatJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

export function stringifyToolResult(value: unknown): string {
  if (typeof value === "string") return value;
  return JSON.stringify(value, null, 2);
}

export function extractTextResult(value: unknown): string {
  if (!value || typeof value !== "object") return stringifyToolResult(value);
  const content = (value as { content?: unknown }).content;
  if (!Array.isArray(content)) return stringifyToolResult(value);

  const text = content
    .map((item) => {
      if (!item || typeof item !== "object") return "";
      const block = item as { type?: unknown; text?: unknown };
      return block.type === "text" && typeof block.text === "string" ? block.text : "";
    })
    .filter(Boolean)
    .join("\n");

  return text || stringifyToolResult(value);
}
