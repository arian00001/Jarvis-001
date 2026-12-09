export type LiveStatus =
  | "idle"
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking"
  | "error";

export type HudSheetType =
  | null
  | "menu"
  | "connecter"
  | "settings"
  | "session"
  | "about";

export type HumorLevel = "OFF" | "LOW" | "MEDIUM" | "HIGH";
export type SarcasmLevel = "OFF" | "LOW" | "MEDIUM" | "HIGH";
export type ResponseStyle = "SHORT" | "BALANCED" | "DETAILED";
export type VoiceMode = "OFF" | "GIRLFRIEND" | "BOYFRIEND";
export type EmotionMood = "NEUTRAL" | "HAPPY" | "SOFT" | "MOODY" | "PROUD";
export type AiProviderKind = "gemini" | "custom";

export interface PersonalityProfile {
  humor: HumorLevel;
  sarcasm: SarcasmLevel;
  roasting: boolean;
  emoji: boolean;
  style: ResponseStyle;
  voiceMode: VoiceMode;
  addressName: string;
  language: string;
  customPromptEnabled: boolean;
  customPrompt: string;
}

export interface ConnectorConfig {
  primaryProvider: AiProviderKind;
  geminiModel: string;
  customEndpoint: string;
  customModel: string;
  useSearchGrounding: boolean;
  timeoutMs: number;
  retryCount: number;
}

export interface VoiceConfig {
  ttsEnabled: boolean;
  speechRate: number;
  speechPitch: number;
}

export interface MemoryItem {
  id: string;
  category: "personal" | "preferences" | "routines" | "contacts" | "notes";
  text: string;
  createdAt: string;
  createdAtMs?: number;
}

export interface CustomSkill {
  id: string;
  name: string;
  trigger: string;
  description: string;
  instructions: string;
  webhookUrl?: string;
  enabled: boolean;
  createdAt: string;
}

export interface McpToolInfo {
  name: string;
  description?: string;
}

export interface McpServerItem {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
  tools: McpToolInfo[];
  lastSyncAt?: string;
  lastError?: string;
}

export interface IntegrationStatusItem {
  id: "gemini" | "github" | "vercel" | "cloudflare";
  name: string;
  configured: boolean;
  envVar: string;
  summary: string;
}

export interface HudAction {
  type: "open_url" | "open_sheet" | "open_camera";
  label: string;
  url?: string;
  androidIntentUrl?: string;
  sheet?: HudSheetType;
  subTab?: string;
}

export interface TerminalEntry {
  id: string;
  command: string;
  output: string;
  ok: boolean;
  timestamp: string;
}

export interface OwnerInfo {
  brand: string;
  productName: string;
  creatorName: string;
  creatorTitle: string;
  creatorCountry: string;
  motto: string;
  bio: string;
  portfolioUrl?: string;
  telegramUrl?: string;
  instagramUrl?: string;
  youtubeUrl?: string;
}

export interface ConnectionTestResult {
  gemini: {
    configured: boolean;
    ok: boolean;
    latencyMs: number | null;
    status: string;
    model: string;
  };
  custom: {
    configured: boolean;
    ok: boolean;
    latencyMs: number | null;
    status: string;
  };
  testedAt: string;
}

export interface VoiceOption {
  id: string;
  display_name: string;
  gender?: string;
  description?: string;
}

export interface AttachedImage {
  dataUrl: string;
  base64: string;
  mimeType: string;
  name: string;
}

export interface TranscriptMessage {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
  imageUrl?: string;
  action?: HudAction;
  timestamp: string;
  mode: "voice" | "text";
}
