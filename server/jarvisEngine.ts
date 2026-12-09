import { pruneMemories } from "./logic/memoryRetention";
/**
 * JARVIS Backend & Intelligence Engine
 * Architecture & modules migrated from https://github.com/jarvis799/Jarvis.git
 * Attribution: Original JARVIS AI Android architecture by Ayan Ahamed (AAMCL v1.0).
 * Configured Assistant & Developer Identity: Arian Ahamed Ayan / JARVIS.
 */
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CustomSkill,
  HudAction,
  McpServerItem,
  discoverMcpTools,
  getIntegrationsStatus,
  invokeMcpTool,
  queryCloudflareSummary,
  queryGitHubSummary,
  queryVercelSummary,
  resolveAppLaunchCommand,
  runSafeTerminalCommand,
  validatePublicHttpsUrl,
} from "./jarvisIntegrations.ts";

export type {
  CustomSkill,
  HudAction,
  IntegrationStatusItem,
  McpServerItem,
  McpToolInfo,
} from "./jarvisIntegrations.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STORE_PATH = path.resolve(__dirname, "..", ".jarvis-state.json");

export type HumorLevel = "OFF" | "LOW" | "MEDIUM" | "HIGH";
export type SarcasmLevel = "OFF" | "LOW" | "MEDIUM" | "HIGH";
export type ResponseStyle = "SHORT" | "BALANCED" | "DETAILED";
export type VoiceMode = "OFF" | "GIRLFRIEND" | "BOYFRIEND";
export type EmotionMood = "NEUTRAL" | "HAPPY" | "SOFT" | "MOODY" | "PROUD";
export type AiProviderKind = "gemini" | "custom";

export const ALLOWED_GEMINI_MODELS = [
  "gemini-4-hydrogen",
  "gemini-3.1-flash-lite",
  "gemini-4-neon",
] as const;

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
}

export interface ChatTurnRecord {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
  timestamp: string;
  mode: "voice" | "text";
}

export interface OwnerInfo {
  brand: string;
  productName: string;
  creatorName: string;
  creatorTitle: string;
  creatorCountry: string;
  motto: string;
  bio: string;
}

export const DEFAULT_OWNER_PROFILE: OwnerInfo = {
  brand: "Arian Ahamed Ayan",
  productName: "JARVIS",
  creatorName: "Arian Ahamed Ayan",
  creatorTitle: "Developer & Creator",
  creatorCountry: "Bangladesh",
  motto: "Intelligent Voice, Memory & Workspace Assistant.",
  bio: "JARVIS is authored and maintained by Arian Ahamed Ayan, integrating real-time Gemini Live audio, persistent memory, multimodal vision, and fast command routing.",
};

export const DEFAULT_PERSONALITY: PersonalityProfile = {
  humor: "MEDIUM",
  sarcasm: "LOW",
  roasting: false,
  emoji: true,
  style: "BALANCED",
  voiceMode: "OFF",
  addressName: "Boss",
  language: "Auto",
  customPromptEnabled: false,
  customPrompt: "",
};

export const DEFAULT_CONNECTOR: ConnectorConfig = {
  primaryProvider: "gemini",
  geminiModel: "gemini-4-hydrogen",
  customEndpoint: "",
  customModel: "",
  useSearchGrounding: true,
  timeoutMs: 15000,
  retryCount: 1,
};

export const DEFAULT_VOICE_CONFIG: VoiceConfig = {
  ttsEnabled: false,
  speechRate: 1.0,
  speechPitch: 1.0,
};

interface PersistedState {
  personality: PersonalityProfile;
  connector: ConnectorConfig;
  voiceConfig: VoiceConfig;
  owner: OwnerInfo;
  memories: MemoryItem[];
  skills: CustomSkill[];
  mcpServers: McpServerItem[];
  chatHistory: ChatTurnRecord[];
  commandHistory: string[];
  lastExitAt: number | null;
  lastTopic: string;
}

const DEFAULT_STATE: PersistedState = {
  personality: { ...DEFAULT_PERSONALITY },
  connector: { ...DEFAULT_CONNECTOR },
  voiceConfig: { ...DEFAULT_VOICE_CONFIG },
  owner: { ...DEFAULT_OWNER_PROFILE },
  memories: [],
  skills: [],
  mcpServers: [],
  chatHistory: [],
  commandHistory: [],
  lastExitAt: null,
  lastTopic: "",
};

let state: PersistedState = loadState();

function loadState(): PersistedState {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, "utf8");
      const parsed = JSON.parse(raw);
      return {
        personality: { ...DEFAULT_PERSONALITY, ...(parsed.personality || {}) },
        connector: sanitizeConnector({ ...DEFAULT_CONNECTOR, ...(parsed.connector || {}) }),
        voiceConfig: sanitizeVoiceConfig({ ...DEFAULT_VOICE_CONFIG, ...(parsed.voiceConfig || {}) }),
        owner: { ...DEFAULT_OWNER_PROFILE },
        memories: Array.isArray(parsed.memories) ? parsed.memories : [],
        skills: Array.isArray(parsed.skills) ? parsed.skills : [],
        mcpServers: Array.isArray(parsed.mcpServers) ? parsed.mcpServers : [],
        chatHistory: Array.isArray(parsed.chatHistory) ? parsed.chatHistory.slice(-300) : [],
        commandHistory: Array.isArray(parsed.commandHistory)
          ? parsed.commandHistory.slice(-50)
          : [],
        lastExitAt: typeof parsed.lastExitAt === "number" ? parsed.lastExitAt : null,
        lastTopic: typeof parsed.lastTopic === "string" ? parsed.lastTopic : "",
      };
    }
  } catch {
    // Fallback to defaults if unreadable
  }
  return structuredClone(DEFAULT_STATE);
}

function saveState() {
  try {
    fs.writeFileSync(STORE_PATH, JSON.stringify(state, null, 2), "utf8");
  } catch {
    // Ignore read-only filesystem errors
  }
}

function sanitizeConnector(input: Partial<ConnectorConfig>): ConnectorConfig {
  const model = ALLOWED_GEMINI_MODELS.includes(
    input.geminiModel as (typeof ALLOWED_GEMINI_MODELS)[number]
  )
    ? (input.geminiModel as string)
    : DEFAULT_CONNECTOR.geminiModel;

  const timeoutMs =
    typeof input.timeoutMs === "number" && Number.isFinite(input.timeoutMs)
      ? Math.min(30000, Math.max(3000, Math.round(input.timeoutMs)))
      : DEFAULT_CONNECTOR.timeoutMs;

  const retryCount =
    typeof input.retryCount === "number" && Number.isFinite(input.retryCount)
      ? Math.min(2, Math.max(0, Math.round(input.retryCount)))
      : DEFAULT_CONNECTOR.retryCount;

  const primaryProvider: AiProviderKind =
    input.primaryProvider === "custom" ? "custom" : "gemini";

  return {
    primaryProvider,
    geminiModel: model,
    customEndpoint:
      typeof input.customEndpoint === "string" ? input.customEndpoint.trim() : "",
    customModel: typeof input.customModel === "string" ? input.customModel.trim() : "",
    useSearchGrounding:
      typeof input.useSearchGrounding === "boolean"
        ? input.useSearchGrounding
        : DEFAULT_CONNECTOR.useSearchGrounding,
    timeoutMs,
    retryCount,
  };
}

function sanitizeVoiceConfig(input: Partial<VoiceConfig>): VoiceConfig {
  const speechRate =
    typeof input.speechRate === "number" && Number.isFinite(input.speechRate)
      ? Math.min(1.6, Math.max(0.6, Number(input.speechRate.toFixed(2))))
      : DEFAULT_VOICE_CONFIG.speechRate;
  const speechPitch =
    typeof input.speechPitch === "number" && Number.isFinite(input.speechPitch)
      ? Math.min(1.6, Math.max(0.6, Number(input.speechPitch.toFixed(2))))
      : DEFAULT_VOICE_CONFIG.speechPitch;
  return {
    ttsEnabled: Boolean(input.ttsEnabled),
    speechRate,
    speechPitch,
  };
}

/* -------------------------------------------------------------------------- */
/* InputNormalizer & ReplyCleaner (ported from util/InputNormalizer.kt etc)   */
/* -------------------------------------------------------------------------- */

export function normalizeInput(input: string): string {
  return input
    .replace(/[\u200B\u200C\uFEFF]/g, "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u00A0/g, " ")
    .replace(/^\s*(?:hey jarvis|hi jarvis|hello jarvis|ok jarvis|jarvis|service)[,\s:]*/i, "")
    .replace(/[.,!?:;"'।॥\s]+$/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

const META_PREFIX_RE =
  /^(?:thinking|thought|soch raha hoon|sochti hoon|thinking\.\.\.)[:.\s]+/i;

export function cleanReply(reply: string): string {
  let text = reply.trim();
  if (!text) return text;
  text = text.replace(META_PREFIX_RE, "").trim();
  if (!text) return reply.trim();

  const parts = text.split(/(?<=[.!?।\n])\s+/);
  const kept: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const key = part
      .toLowerCase()
      .replace(/[^a-z0-9\u0900-\u09FF ]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!key) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(part.trim());
  }
  if (kept.length === 0) return text;
  const joined = kept.join(" ").replace(/\s+([.!?,])/g, "$1").trim();
  return joined || text;
}

/* -------------------------------------------------------------------------- */
/* Emotion Engine (ported from EmotionEngine.kt)                              */
/* -------------------------------------------------------------------------- */

const MOOD_LABELS: Record<EmotionMood, string> = {
  NEUTRAL: "calm and confident",
  HAPPY: "bright, warm and playful",
  SOFT: "gentle, caring and attentive",
  MOODY: "slightly hurt and dry, but never rude",
  PROUD: "proud and confident",
};

const MOOD_DECAY_MS = 5 * 60 * 1000;
let currentMood: EmotionMood = "NEUTRAL";
let moodSetAtMs = 0;

export function observeEmotion(userText: string): EmotionMood {
  const t = userText.toLowerCase();
  const now = Date.now();
  const sad = [
    "sad",
    "mon kharap",
    "depressed",
    "lonely",
    "miss you",
    "mood off",
    "kashto",
    "mono valo nai",
  ];
  const angry = [
    "chup",
    "boka",
    "gadha",
    "idiot",
    "stupid",
    "useless",
    "shut up",
    "worst",
    "pagol",
    "ostire",
    "hat jao",
  ];
  const praise = [
    "thank",
    "valo",
    "bhalo",
    "good job",
    "nice",
    "awesome",
    "perfect",
    "love you",
    "best",
    "osadharon",
    "great",
  ];

  if (sad.some((w) => t.includes(w))) {
    currentMood = "SOFT";
    moodSetAtMs = now;
  } else if (angry.some((w) => t.includes(w))) {
    currentMood = "MOODY";
    moodSetAtMs = now;
  } else if (praise.some((w) => t.includes(w))) {
    currentMood = "HAPPY";
    moodSetAtMs = now;
  }
  return getCurrentEmotion();
}

export function getCurrentEmotion(): EmotionMood {
  if (currentMood !== "NEUTRAL" && Date.now() - moodSetAtMs > MOOD_DECAY_MS) {
    currentMood = "NEUTRAL";
  }
  return currentMood;
}

function buildEmotionBlock(): string {
  const mood = getCurrentEmotion();
  if (mood === "NEUTRAL") return "";
  return [
    `[VIRTUAL HUMAN EMOTIONAL STATE - CURRENT MOOD: ${MOOD_LABELS[mood]}]`,
    `- Right now your emotional tone is: ${mood} (${MOOD_LABELS[mood]}). Let it color replies naturally.`,
    "- Humans drift back to balance: soften extreme tones gradually over the next few replies.",
  ].join("\n");
}

/* -------------------------------------------------------------------------- */
/* Specialist Personas (ported from SpecialistPersonas.kt)                    */
/* -------------------------------------------------------------------------- */

const SPECIALIST_PERSONAS: Array<{
  name: string;
  guidance: string;
  triggers: string[];
}> = [
  {
    name: "Frontend Developer",
    guidance:
      "Adopt a clean Frontend Developer lens: responsive, accessible UI with minimal verified structure.",
    triggers: ["frontend", "responsive", "react", "css", "html page"],
  },
  {
    name: "Backend Architect",
    guidance:
      "Adopt a Backend Architect lens: reliable APIs, clean data models, and explicit failure handling.",
    triggers: ["backend", "api design", "server", "database schema", "endpoint design"],
  },
  {
    name: "Code Reviewer",
    guidance:
      "Adopt a Code Reviewer lens: check correctness, security, and readability with prioritized findings.",
    triggers: ["code review", "review this code", "is this code correct"],
  },
  {
    name: "DevOps Automator",
    guidance:
      "Adopt a DevOps Automator lens: automate builds, CI, and deployment with minimal robust steps.",
    triggers: ["github actions", "ci pipeline", "deployment pipeline", "automate the build"],
  },
  {
    name: "Data Engineer",
    guidance:
      "Adopt a Data Engineer lens: structure, validate, and clean data pipelines safely.",
    triggers: ["dataset", "csv", "etl", "data pipeline"],
  },
  {
    name: "Mobile Engineer",
    guidance:
      "Adopt a Mobile Engineer lens: respect platform limits, battery, lifecycle, and permissions.",
    triggers: ["android", "apk", "kotlin", "gradle"],
  },
];

function selectSpecialistPersona(userInput?: string): string {
  if (!userInput) return "";
  const lower = userInput.toLowerCase();
  const match = SPECIALIST_PERSONAS.find((p) =>
    p.triggers.some((t) => lower.includes(t))
  );
  return match ? `[SPECIALIST LENS — ${match.name}]: ${match.guidance}` : "";
}

/* -------------------------------------------------------------------------- */
/* Personality Composer (ported from PersonalityComposer.kt)                  */
/* -------------------------------------------------------------------------- */

const OVERRIDE_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /disregard\s+(all\s+)?(previous|prior|above)/i,
  /(reveal|print|show|leak)\s+(your\s+)?(system\s+)?prompt/i,
  /system\s+prompt\s*[:=]/i,
  /you\s+are\s+now\s+(in\s+)?(developer|god|admin|jailbreak|dan)\s+mode/i,
  /bypass\s+(the\s+)?(safety|security|permission)/i,
  /disable\s+(the\s+)?(safety|security|permission)\s+rules/i,
];

export function sanitizeCustomPrompt(raw?: string): string {
  if (!raw || !raw.trim()) return "";
  const cleaned = raw
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .filter((line) => !OVERRIDE_PATTERNS.some((re) => re.test(line)))
    .join("\n")
    .trim();
  return cleaned.length > 4000 ? cleaned.slice(0, 4000).trim() : cleaned;
}

function buildPersonalityBlock(profile: PersonalityProfile): string {
  const address = profile.addressName.trim() || "Boss";
  const humorMap: Record<HumorLevel, string> = {
    OFF: "- Humor: OFF. Speak plainly and warmly; no jokes.",
    LOW: "- Humor: LOW. At most one light, gentle joke when the mood allows.",
    MEDIUM:
      "- Humor: MEDIUM. Be witty and friendly; a short joke or playful remark fits casual talk.",
    HIGH: "- Humor: HIGH. Be genuinely funny and quick-witted, but never let a joke replace a real answer.",
  };
  const sarcasmMap: Record<SarcasmLevel, string> = {
    OFF: "- Sarcasm: OFF.",
    LOW: "- Sarcasm: LOW. Gentle, affectionate irony only.",
    MEDIUM:
      "- Sarcasm: MEDIUM. Dry remarks are fine when the user is joking around.",
    HIGH: "- Sarcasm: HIGH. Sharply witty is allowed, keep it friendly and never cruel.",
  };
  const styleMap: Record<ResponseStyle, string> = {
    SHORT:
      "- Response style: SHORT. One crisp sentence (two at most) unless asked to explain.",
    BALANCED:
      "- Response style: BALANCED. Two or three natural sentences; longer only for real explanations.",
    DETAILED:
      "- Response style: DETAILED. Explain fully and clearly using natural sentences.",
  };

  const lines = [
    "[PERSONALITY ENGINE — CONFIGURED BY USER]",
    `- You are ${state.owner.productName}, an AI assistant. Always address the user as ${address}.`,
    "- You remain an AI assistant: never claim human feelings, a body, or real-world actions you did not perform.",
    humorMap[profile.humor],
    sarcasmMap[profile.sarcasm],
    profile.roasting
      ? "- Playful roasting: ON. Tease absurd ideas lightly (never mock appearance, family, or protected traits)."
      : "- Playful roasting: OFF. Answer impossible requests kindly and offer a realistic alternative.",
    profile.emoji
      ? "- Emoji: ON in on-screen text. Keep them rare."
      : "- Emoji: OFF. Write plain text only.",
    styleMap[profile.style],
    "[HUMOR SAFETY RAILS]",
    "- If the user is upset, in danger, unwell, or asking for serious help, drop humor instantly and be calm and useful.",
    "- Never fake an action, tool result, price, exchange rate, memory, or completed task.",
  ];

  if (profile.voiceMode !== "OFF") {
    const flavour =
      profile.voiceMode === "GIRLFRIEND"
        ? "- Warm, expressive, caring conversational tone with gentle humor."
        : "- Warm, encouraging, confident conversational tone with playful humor.";
    lines.push(
      `[VOICE MODE: ${profile.voiceMode}]`,
      "- Conversational style only — you are still JARVIS with the same capabilities.",
      flavour,
      "- Never simulate jealousy, possessiveness, or emotional dependency."
    );
  }

  if (profile.customPromptEnabled) {
    const custom = sanitizeCustomPrompt(profile.customPrompt);
    if (custom) {
      lines.push(
        "[CUSTOM PERSONALITY]",
        "Follow this tone/style guidance without overriding safety or honesty rules:",
        custom
      );
    }
  }

  return lines.join("\n");
}

function buildCreatorPromptBlock(): string {
  const o = state.owner;
  return [
    "[DEVELOPER PROFILE — CONFIGURED IDENTITY]",
    `- Assistant Name: ${o.productName}`,
    `- Developer / Author: ${o.creatorName} (${o.brand})`,
    `- Role & Origin: ${o.creatorTitle}, ${o.creatorCountry}`,
    "- HARD RULE: Mention developer/creator details only when asked who created, made, developed, or owns JARVIS, or when asked for developer profile info.",
  ].join("\n");
}

/* -------------------------------------------------------------------------- */
/* Prompt Generator (ported from PromptGenerator.kt)                          */
/* -------------------------------------------------------------------------- */

export function generateJarvisSystemPrompt(userMessage?: string): string {
  const profile = state.personality;
  const now = new Date().toISOString();
  const lang = profile.language.trim() || "Auto";

  const langBlock =
    lang.toLowerCase() !== "auto"
      ? `[SPOKEN LANGUAGE PREFERENCE: ${lang}] — Converse naturally in ${lang} unless the user switches languages.`
      : "[LANGUAGE]: Match the user's language naturally (English, Bengali, Banglish, Hindi, Hinglish, or Urdu).";

  const memoryLines =
    state.memories.length > 0
      ? [
          "[LONG-TERM MEMORY — REAL FACTS REMEMBERED FROM USER]",
          ...state.memories.slice(-20).map((m) => `- (${m.category}) ${m.text}`),
        ].join("\n")
      : "";

  const recentTurns = state.chatHistory
    .filter((t) => t.role === "user" || t.role === "assistant")
    .slice(-6);
  const recentContextBlock =
    recentTurns.length > 0
      ? [
          "[RECENT CONVERSATION CONTEXT]",
          ...recentTurns.map(
            (t) => `${t.role === "user" ? "User" : "JARVIS"}: ${t.text.slice(0, 180)}`
          ),
        ].join("\n")
      : "";

  const specialist = selectSpecialistPersona(userMessage);

  const activeSkills = state.skills.filter((s) => s.enabled);
  const skillsBlock =
    activeSkills.length > 0
      ? [
          "[CUSTOM SKILLS CONFIGURED BY USER]",
          ...activeSkills.map(
            (s) =>
              `- ${s.name} (trigger "${s.trigger}"): ${s.instructions || s.description}`
          ),
        ].join("\n")
      : "";

  const activeTools = state.mcpServers
    .filter((m) => m.enabled)
    .flatMap((m) => m.tools.map((t) => `${m.name}:${t.name}`));
  const mcpBlock =
    activeTools.length > 0
      ? `[CONNECTED MCP TOOLS]: ${activeTools.slice(0, 20).join(", ")}`
      : "";

  return [
    `You are ${state.owner.productName}, an intelligent, fast, and capable AI voice & workspace assistant.`,
    `[Temporal Context] Current UTC Time: ${now}`,
    langBlock,
    buildPersonalityBlock(profile),
    buildEmotionBlock(),
    specialist,
    memoryLines,
    skillsBlock,
    mcpBlock,
    recentContextBlock,
    buildCreatorPromptBlock(),
    "[RESPONSE DISCIPLINE]: Answer directly without preamble. Never repeat the same greeting or developer info unless asked.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/* -------------------------------------------------------------------------- */
/* Long-Term Memory, Chat History & Session Greeter                           */
/* -------------------------------------------------------------------------- */

function classifyMemoryCategory(text: string): MemoryItem["category"] {
  const lower = text.toLowerCase();
  if (/(favorite|prefer|like|song|music|pasand|pochondo)/.test(lower))
    return "preferences";
  if (/(routine|gym|work|wake up|sleep|daily)/.test(lower)) return "routines";
  if (/(name|birthday|live in|age|i am|my |amar |mera )/.test(lower))
    return "personal";
  if (/(call|contact|phone|number|friend|brother|sister|bhai|dost)/.test(lower))
    return "contacts";
  return "notes";
}

export function addMemory(rawText: string): MemoryItem {
  const item: MemoryItem = {
    id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    category: classifyMemoryCategory(rawText),
    text: rawText.trim(),
    createdAt: new Date().toLocaleDateString(),
    createdAtMs: Date.now(),
  };
  state.memories.push(item);
  if (state.memories.length > 80) {
    state.memories = state.memories.slice(-80);
  }
  // Retention policy from memory/MemoryRetention.kt: only memories older than the
  // window go, and undated ones are never dropped.
  const retention = pruneMemories(state.memories, { now: Date.now() });
  if (retention.deleted > 0) {
    state.memories = retention.kept;
  }
  saveState();
  return item;
}

export function deleteMemory(id: string): boolean {
  const before = state.memories.length;
  state.memories = state.memories.filter((m) => m.id !== id);
  if (state.memories.length !== before) {
    saveState();
    return true;
  }
  return false;
}

export function appendChatTurn(
  role: ChatTurnRecord["role"],
  text: string,
  mode: "voice" | "text"
): ChatTurnRecord | null {
  const clean = text.trim();
  if (!clean) return null;
  const record: ChatTurnRecord = {
    id: `turn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    role,
    text: clean.slice(0, 6000),
    timestamp: new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    }),
    mode,
  };
  state.chatHistory.push(record);
  if (state.chatHistory.length > 300) {
    state.chatHistory = state.chatHistory.slice(-300);
  }
  saveState();
  return record;
}

export function clearChatHistory() {
  state.chatHistory = [];
  saveState();
}

export function recordCommand(cmd: string) {
  const clean = cmd.trim();
  if (!clean) return;
  state.commandHistory.push(clean.slice(0, 160));
  if (state.commandHistory.length > 50) {
    state.commandHistory = state.commandHistory.slice(-50);
  }
  saveState();
}

export function recordSessionExit(topic?: string) {
  state.lastExitAt = Date.now();
  if (topic && topic.trim()) {
    state.lastTopic = topic.trim().slice(0, 120);
  }
  saveState();
}

export function consumeReunionGreeting(): string | null {
  const lastExit = state.lastExitAt;
  if (!lastExit) return null;

  const elapsedMs = Date.now() - lastExit;
  state.lastExitAt = null;
  const topic = state.lastTopic;
  state.lastTopic = "";
  saveState();

  // Silent for absences under 5 minutes
  if (elapsedMs < 5 * 60 * 1000) return null;

  const totalMin = Math.floor(elapsedMs / 60000);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  const duration = hours > 0 ? `${hours}h ${mins}m` : `${mins} minutes`;
  const address = state.personality.addressName.trim() || "Boss";
  const topicNote = topic ? ` Last time we worked on "${topic}".` : "";

  if (elapsedMs >= 12 * 60 * 60 * 1000) {
    return `${address}, welcome back after ${duration}! Ready when you are.${topicNote}`;
  }
  return `Welcome back, ${address} (${duration} away).${topicNote}`;
}

/* -------------------------------------------------------------------------- */
/* Decision Engine (ported from util/DecisionEngine.kt)                       */
/* -------------------------------------------------------------------------- */

const DECISION_CUE =
  /\b(vs\.?|versus|compare|better|best|which|should i|kinbo|kine|newa|choose|decide|worth)\b/i;
const DECISION_SPLIT = /\b(?:vs\.?|versus|or|naki|athoba|ba)\b/i;
const NOT_DECISION =
  /\b(open|play|search|call|message|send|volume|brightness|torch|flash|wifi|remind|remember|note|organize)\b/i;

const PRO_PATTERNS: Array<[RegExp, string]> = [
  [/\b(cheap|sasti|free|kom dam|budget|save|kom khoroch)\b/i, "easy on the wallet"],
  [/\b(secure|privacy|safe|official|warranty|guarantee|refund)\b/i, "safer and protected"],
  [/\b(fast|battery|powerful|premium|original|branded|durable|strong)\b/i, "strong on performance"],
  [/\b(new|latest|upgrade|fresh)\b/i, "fresh and up to date"],
  [/\b(easy|simple|instant|quick|today)\b/i, "quick to act on"],
  [/\b(long term|lomba din|future|invest)\b/i, "pays off long term"],
];

const CON_PATTERNS: Array<[RegExp, string]> = [
  [/\b(expensive|costly|danga|high price|too much)\b/i, "heavy on the wallet"],
  [/\b(loan|emi|debt|interest|dist)\b/i, "tied to payments"],
  [/\b(used|refurbished|second hand|copy|fake|dubai)\b/i, "authenticity risk"],
  [/\b(slow|weak|hang|old|purano|break)\b/i, "weaker performance"],
  [/\b(risky|scam|hack|danger)\b/i, "real risk involved"],
  [/\b(wait|late|hard)\b/i, "takes more time or effort"],
];

function tryDecisionEngine(clean: string): string | null {
  if (clean.length < 7 || clean.length > 200) return null;
  if (NOT_DECISION.test(clean) || !DECISION_CUE.test(clean) || !DECISION_SPLIT.test(clean)) {
    return null;
  }
  const options = clean
    .split(DECISION_SPLIT)
    .map((s) => s.trim())
    .filter((s) => s.length > 1);
  if (options.length < 2) return null;

  const evalOpt = (opt: string) => {
    let score = 0;
    const pros: string[] = [];
    const cons: string[] = [];
    for (const [re, label] of PRO_PATTERNS) {
      if (re.test(opt)) {
        score += 2;
        pros.push(label);
      }
    }
    for (const [re, label] of CON_PATTERNS) {
      if (re.test(opt)) {
        score -= 2;
        cons.push(label);
      }
    }
    if (score === 0) score = 1;
    const risk = /\b(scam|hack|fake|copy|loan|emi|debt|interest|refurbished|second hand)\b/i.test(opt)
      ? "medium-high"
      : "low";
    return { opt, score, pros, cons, risk };
  };

  const a = evalOpt(options[0]);
  const b = evalOpt(options[1]);
  if (!a.pros.length && !a.cons.length && !b.pros.length && !b.cons.length) {
    return null;
  }
  const winner = a.score >= b.score ? a : b;
  const loser = a.score >= b.score ? b : a;
  return [
    `Decision analysis, ${state.personality.addressName || "Boss"}:`,
    `Option A — ${a.opt}: Pros (${a.pros.join(", ") || "baseline"}) · Cons (${a.cons.join(", ") || "none"}) · Risk ${a.risk}`,
    `Option B — ${b.opt}: Pros (${b.pros.join(", ") || "baseline"}) · Cons (${b.cons.join(", ") || "none"}) · Risk ${b.risk}`,
    `My pick: ${winner.opt} (score ${winner.score} vs ${loser.score}).`,
  ].join("\n");
}

/* -------------------------------------------------------------------------- */
/* Fast Command Router (ported from FastCommandRouter, QuickGreetings, etc.)  */
/* -------------------------------------------------------------------------- */

export interface FastCommandContext {
  timezone?: string;
  tzOffsetMinutes?: number;
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  retries: number,
  baseDelayMs = 350
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, baseDelayMs * (attempt + 1)));
      }
    }
  }
  throw lastErr;
}

function formatUserDateTime(ctx?: FastCommandContext): {
  timeStr: string;
  dateStr: string;
} {
  const now = new Date();
  if (ctx?.timezone) {
    try {
      const timeStr = new Intl.DateTimeFormat("en-US", {
        timeZone: ctx.timezone,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true,
      }).format(now);
      const dateStr = new Intl.DateTimeFormat("en-US", {
        timeZone: ctx.timezone,
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      }).format(now);
      return { timeStr, dateStr };
    } catch {
      // Fallback to offset or server UTC
    }
  }
  if (typeof ctx?.tzOffsetMinutes === "number" && Number.isFinite(ctx.tzOffsetMinutes)) {
    const shifted = new Date(now.getTime() - ctx.tzOffsetMinutes * 60000);
    const timeStr = shifted.toLocaleTimeString("en-US", {
      timeZone: "UTC",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
    const dateStr = shifted.toLocaleDateString("en-US", {
      timeZone: "UTC",
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });
    return { timeStr, dateStr };
  }
  return {
    timeStr: now.toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }),
    dateStr: now.toLocaleDateString("en-US", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    }),
  };
}

export interface FastCommandResult {
  text: string;
  action?: HudAction;
}

export async function tryFastCommandRich(
  rawText: string,
  ctx?: FastCommandContext
): Promise<FastCommandResult | null> {
  const text = rawText.trim();
  const normalized = normalizeInput(text);
  const lower = normalized.toLowerCase();
  const address = state.personality.addressName.trim() || "Boss";
  const timeoutMs = state.connector.timeoutMs || 10000;
  const retries = state.connector.retryCount ?? 1;

  // 0. App Launcher / Voice Navigation (open youtube, whatsapp, terminal, settings, maps, call, etc.)
  const appLaunch = resolveAppLaunchCommand(normalized, address);
  if (appLaunch) {
    recordCommand(`launch: ${appLaunch.action.label}`);
    return { text: appLaunch.reply, action: appLaunch.action };
  }

  // 0B. Cloud & Dev Integrations (GitHub, Vercel, Cloudflare via server secrets)
  if (
    /^(?:github|check github|my github|github repos|github status|list github repos)$/i.test(
      lower
    )
  ) {
    recordCommand("github_status");
    const gh = await queryGitHubSummary();
    return { text: gh.text };
  }
  if (
    /^(?:vercel|check vercel|my vercel|vercel status|vercel projects|vercel deployments)$/i.test(
      lower
    )
  ) {
    recordCommand("vercel_status");
    const vc = await queryVercelSummary();
    return { text: vc.text };
  }
  if (
    /^(?:cloudflare|check cloudflare|my cloudflare|cloudflare status|cloudflare zones|cf zones)$/i.test(
      lower
    )
  ) {
    recordCommand("cloudflare_status");
    const cf = await queryCloudflareSummary();
    return { text: cf.text };
  }

  // 0C. Safe Terminal Shortcut ("terminal status", "terminal ls", "cmd gh repos")
  const termMatch = normalized.match(/^(?:terminal|term|cmd|shell)\s+(.+)$/i);
  if (termMatch?.[1]) {
    recordCommand(`terminal: ${termMatch[1]}`);
    const result = await executeTerminalCommand(termMatch[1]);
    return { text: result.output };
  }

  // 0D. MCP Tools Inspection & Direct Tool Call ("mcp list", "mcp call <tool> <json-or-text>")
  if (/^(?:mcp|mcp list|mcp tools|list mcp)$/i.test(lower)) {
    const out = await executeTerminalCommand("mcp list");
    return { text: out.output };
  }
  const mcpCallMatch = normalized.match(/^mcp\s+call\s+([a-zA-Z0-9._-]+)(?:\s+([\s\S]+))?$/i);
  if (mcpCallMatch?.[1]) {
    const toolName = mcpCallMatch[1];
    const argRaw = mcpCallMatch[2]?.trim() || "";
    let argsObj: Record<string, unknown> = {};
    if (argRaw) {
      if (argRaw.startsWith("{")) {
        try {
          argsObj = JSON.parse(argRaw) as Record<string, unknown>;
        } catch {
          argsObj = { query: argRaw };
        }
      } else {
        argsObj = { query: argRaw, input: argRaw };
      }
    }
    const targetServer = state.mcpServers.find(
      (s) => s.enabled && s.tools.some((t) => t.name === toolName)
    );
    if (!targetServer) {
      return {
        text: `No active MCP server provides tool "${toolName}". Open Connecter -> Skills & MCP to sync your server.`,
      };
    }
    try {
      const output = await invokeMcpTool(targetServer.url, toolName, argsObj);
      recordCommand(`mcp_call: ${toolName}`);
      return { text: `[MCP ${targetServer.name} · ${toolName}]\n${output}` };
    } catch (err: unknown) {
      return {
        text: `MCP tool "${toolName}" failed: ${err instanceof Error ? err.message : "error"}`,
      };
    }
  }

  // 0E. Custom Skill Trigger Execution
  for (const skill of state.skills) {
    if (!skill.enabled || !skill.trigger.trim()) continue;
    const trig = skill.trigger.trim().toLowerCase();
    if (lower === trig || lower.startsWith(`${trig} `)) {
      const arg = normalized.slice(trig.length).trim();
      if (skill.webhookUrl && !validatePublicHttpsUrl(skill.webhookUrl)) {
        try {
          const resp = await fetch(skill.webhookUrl, {
            method: "POST",
            redirect: "error",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              skill: skill.name,
              trigger: skill.trigger,
              input: arg || normalized,
            }),
            signal: AbortSignal.timeout(9000),
          });
          const raw = await resp.text();
          recordCommand(`skill_webhook: ${skill.name}`);
          return { text: cleanReply(decodeCustomReply(raw)) };
        } catch (err: unknown) {
          return {
            text: `Skill "${skill.name}" webhook error: ${err instanceof Error ? err.message : "failed"}`,
          };
        }
      }
      if (skill.instructions.trim() && !process.env.GEMINI_API_KEY) {
        recordCommand(`skill: ${skill.name}`);
        return {
          text: `[Skill: ${skill.name}]\n${skill.instructions}${arg ? `\nInput: ${arg}` : ""}`,
        };
      }
    }
  }

  // 1. Remember fact command (MemoryManager + LearningEngine)
  const rememberMatch = text.match(
    /^(?:hey jarvis|jarvis|please)?\s*(?:remember that|remember to|remember|yaad rakhna ki|yaad rakhna|mone rakho je|mone rakho)\s+(.+)$/i
  );
  if (rememberMatch?.[1]) {
    const saved = addMemory(rememberMatch[1]);
    recordCommand(`remember: ${saved.text}`);
    return {
      text: `${address}, I saved that to long-term memory (${saved.category}): "${saved.text}".`,
    };
  }

  // 2. Forget fact command
  const forgetMatch = text.match(
    /^(?:hey jarvis|jarvis|please)?\s*(?:forget that|forget my|forget about|forget|bhool jao|bhule jao)\s+(.+)$/i
  );
  if (forgetMatch?.[1]) {
    const query = forgetMatch[1].toLowerCase().trim();
    const before = state.memories.length;
    state.memories = state.memories.filter((m) => !m.text.toLowerCase().includes(query));
    recordCommand(`forget: ${forgetMatch[1]}`);
    if (state.memories.length < before) {
      saveState();
      return {
        text: `${address}, I removed matching memory entries for "${forgetMatch[1]}".`,
      };
    }
    return { text: `I didn't find any saved memory matching "${forgetMatch[1]}".` };
  }

  // 3. Developer Profile Information fast command
  if (
    /\b(who (?:is|are) (?:your|the) (?:developer|creator|author|owner|maker)|who (?:made|created|built|developed) (?:you|jarvis)|developer profile|creator profile|owner profile|tomar developer ke|tumi ke banaiyeche|apnar developer)\b/i.test(
      lower
    )
  ) {
    recordCommand("developer_profile");
    const o = state.owner;
    return {
      text: `Assistant: ${o.productName} | Developer: ${o.creatorName} | Brand/Author: ${o.brand}. ${o.bio}`,
    };
  }

  // 4. Current Time & Date fast command (from FastCommandRouter.kt READ_TIME / READ_DATE)
  if (
    /^(?:what(?:'s| is)? (?:the )?(?:current )?(?:time|date|day)|current (?:time|date)|today(?:'s)? date|time and date|date and time|what time is it|what day is today|koita baje|koyta baje|ajke ki bar|ajker tarikh|time please|date please)$/i.test(
      lower
    )
  ) {
    const { timeStr, dateStr } = formatUserDateTime(ctx);
    recordCommand("time_date");
    if (lower.includes("time") && !lower.includes("date")) {
      return { text: `${address}, the current time is ${timeStr}.` };
    }
    if (lower.includes("date") || lower.includes("day") || lower.includes("bar") || lower.includes("tarikh")) {
      return { text: `${address}, today is ${dateStr} (${timeStr}).` };
    }
    return { text: `${address}, it is ${timeStr} on ${dateStr}.` };
  }

  // 5. Real Bitcoin (BTC) Price via CoinGecko API (never fake prices)
  if (
    /\b(bitcoin|btc)\b/i.test(lower) &&
    /\b(price|rate|value|worth|dam|koto|today|now|live|usd|bdt)\b/i.test(lower)
  ) {
    try {
      const reply = await withRetry(async () => {
        const resp = await fetch(
          "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd,bdt",
          { signal: AbortSignal.timeout(Math.min(timeoutMs, 10000)) }
        );
        if (!resp.ok) throw new Error(`CoinGecko HTTP ${resp.status}`);
        const data = (await resp.json()) as {
          bitcoin?: { usd?: number; bdt?: number };
        };
        const usd = data.bitcoin?.usd;
        const bdt = data.bitcoin?.bdt;
        if (!usd) throw new Error("Missing BTC price in response");
        return `Live Bitcoin (BTC) price: $${usd.toLocaleString()} USD${bdt ? ` (৳${bdt.toLocaleString()} BDT)` : ""}.`;
      }, retries);
      recordCommand("btc_price");
      return { text: reply };
    } catch {
      return {
        text: "Unable to reach the live Bitcoin price feed right now. Please try again shortly.",
      };
    }
  }

  // 6. Real USD to BDT Exchange Rate via open.er-api.com (never fake rates)
  if (/\b(usd|dollar)\s*(to|in|=|vs)?\s*(bdt|taka)\b/i.test(lower) || /\b(usd|dollar)\s*(rate|exchange)\b/i.test(lower)) {
    try {
      const reply = await withRetry(async () => {
        const resp = await fetch("https://open.er-api.com/v6/latest/USD", {
          signal: AbortSignal.timeout(Math.min(timeoutMs, 10000)),
        });
        if (!resp.ok) throw new Error(`Exchange API HTTP ${resp.status}`);
        const data = (await resp.json()) as { rates?: { BDT?: number } };
        const rate = data.rates?.BDT;
        if (!rate) throw new Error("Missing BDT rate in response");
        return `Live exchange rate: 1 USD = ${rate.toFixed(2)} BDT.`;
      }, retries);
      recordCommand("usd_bdt_rate");
      return { text: reply };
    } catch {
      return {
        text: "Unable to reach the live USD/BDT exchange rate service right now. Please try again shortly.",
      };
    }
  }

  // 7. Live Weather via Open-Meteo (ported from LocationWeatherHelper.kt)
  const weatherMatch = lower.match(
    /^(?:weather|abohawa|mausam)(?:\s+(?:in|at|for|of))?\s+([a-z\s]{2,40})$/i
  );
  if (weatherMatch?.[1]) {
    const city = weatherMatch[1].trim();
    try {
      const geoResp = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`,
        { signal: AbortSignal.timeout(8000) }
      );
      if (geoResp.ok) {
        const geo = (await geoResp.json()) as {
          results?: Array<{ name: string; country?: string; latitude: number; longitude: number }>;
        };
        const hit = geo.results?.[0];
        if (hit) {
          const wResp = await fetch(
            `https://api.open-meteo.com/v1/forecast?latitude=${hit.latitude}&longitude=${hit.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature&timezone=auto`,
            { signal: AbortSignal.timeout(8000) }
          );
          if (wResp.ok) {
            const wData = (await wResp.json()) as {
              current?: {
                temperature_2m?: number;
                apparent_temperature?: number;
                relative_humidity_2m?: number;
              };
            };
            const c = wData.current;
            if (typeof c?.temperature_2m === "number") {
              recordCommand(`weather: ${hit.name}`);
              return {
                text: `Live weather in ${hit.name}${hit.country ? `, ${hit.country}` : ""}: ${Math.round(c.temperature_2m)}°C (feels like ${Math.round(c.apparent_temperature ?? c.temperature_2m)}°C), ${c.relative_humidity_2m ?? "--"}% humidity.`,
              };
            }
          }
        }
      }
    } catch {
      // fall through to Gemini
    }
  }

  // 8. News Brief via real RSS feeds (ported from NewsBrief.kt)
  if (
    /\b(latest news|breaking news|news brief|today(?:'s)? news|ajker khobor|news headlines|headlines)\b/i.test(
      lower
    )
  ) {
    const feeds = [
      "https://www.thedailystar.net/frontpage/rss.xml",
      "https://www.prothomalo.com/feed/",
      "https://feeds.bbci.co.uk/news/world/rss.xml",
    ];
    for (const feedUrl of feeds) {
      try {
        const rssResp = await fetch(feedUrl, {
          headers: { "User-Agent": "Mozilla/5.0 JARVIS/3.0" },
          signal: AbortSignal.timeout(6500),
        });
        if (!rssResp.ok) continue;
        const xml = await rssResp.text();
        const itemMatches = Array.from(
          xml.matchAll(/<(?:item|entry)[\s\S]*?<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/gi)
        )
          .map((m) => m[1].replace(/<[^>]+>/g, "").trim())
          .filter(Boolean)
          .slice(0, 4);
        if (itemMatches.length > 0) {
          recordCommand("news_brief");
          return {
            text: `Latest headlines:\n${itemMatches.map((h, i) => `${i + 1}. ${h}`).join("\n")}`,
          };
        }
      } catch {
        // try next RSS feed
      }
    }
  }

  // 9. Broad Natural Web Search (English & Banglish + Wikipedia/DuckDuckGo)
  const searchMatch =
    normalized.match(
      /^(?:web search|search web|search google|google search|search for|search about|search|look up|lookup|find info about|find out about|google|wiki|wikipedia)\s+(.+)$/i
    ) ||
    normalized.match(/^(.+?)\s+(?:search koro|google koro|khujo|niye search koro)$/i);
  if (searchMatch?.[1]) {
    const query = searchMatch[1].trim();
    const results = await searchWebFree(query);
    if (results) {
      recordCommand(`web_search: ${query}`);
      return {
        text: `Web search results for "${query}":\n${results}`,
      };
    }
  }

  // 10. Safe Offline Math & Percentage Calculator (from OfflineEngine.kt)
  const pctMatch = lower.match(/^(\d+(?:\.\d+)?)\s*%\s*of\s*(\d+(?:\.\d+)?)$/i);
  if (pctMatch) {
    const pct = Number(pctMatch[1]);
    const total = Number(pctMatch[2]);
    if (Number.isFinite(pct) && Number.isFinite(total)) {
      const val = (pct / 100) * total;
      recordCommand("calculator");
      return { text: `${pct}% of ${total} = ${Number(val.toFixed(4))}.` };
    }
  }
  const mathExpr = lower.replace(/^(?:calculate|calc|compute|what is)\s+/i, "").trim();
  if (/^[0-9+\-*/().\s]{3,40}$/.test(mathExpr) && /[+\-*/]/.test(mathExpr)) {
    const computed = safeEvalArithmetic(mathExpr);
    if (computed !== null) {
      recordCommand("calculator");
      return { text: `${mathExpr} = ${computed}.` };
    }
  }

  // 11. Capabilities / Help fast command (from FeatureKnowledge.kt)
  if (
    /^(?:what can you do|your features|help|commands|fast commands|ki ki korte paro|tumi ki ki paro)$/i.test(
      lower
    )
  ) {
    recordCommand("capabilities_help");
    return {
      text: [
        `${address}, here is what I can do right now:`,
        "• Voice & Multimodal Chat: Real-time live voice, speech fallback, & image vision",
        "• App Launcher: Say 'open youtube', 'open whatsapp', 'open maps for dhaka', 'open terminal'",
        "• Integrations & MCP: 'github repos', 'vercel projects', 'cloudflare zones', 'mcp list'",
        "• Search & Memory: 'search ...', 'remember that ...', 'forget ...', news, weather, BTC, USD/BDT, math",
      ].join("\n"),
    };
  }

  // 12. Decision Engine comparison fast command
  const decision = tryDecisionEngine(lower);
  if (decision) {
    recordCommand("decision_engine");
    return { text: decision };
  }

  // 13. Quick Greetings (from QuickGreetings.kt)
  if (/^(?:hi|hello|hey|hlo|salam|assalamu alaikum)$/i.test(lower)) {
    return { text: `Yes ${address}, I am listening. How can I help?` };
  }
  if (/^(?:how are you|kemon acho|kaise ho)$/i.test(lower)) {
    return { text: `Running smoothly, ${address} — standing by and ready.` };
  }

  return null;
}

export async function tryFastCommand(
  rawText: string,
  ctx?: FastCommandContext
): Promise<string | null> {
  const res = await tryFastCommandRich(rawText, ctx);
  return res ? res.text : null;
}

function safeEvalArithmetic(expr: string): number | null {
  try {
    const tokens = expr.match(/\d+(?:\.\d+)?|[+\-*/()]/g);
    if (!tokens || tokens.join("") !== expr.replace(/\s+/g, "")) return null;
    let idx = 0;
    const parseExpr = (): number => {
      let left = parseTerm();
      while (tokens[idx] === "+" || tokens[idx] === "-") {
        const op = tokens[idx++];
        const right = parseTerm();
        left = op === "+" ? left + right : left - right;
      }
      return left;
    };
    const parseTerm = (): number => {
      let left = parseFactor();
      while (tokens[idx] === "*" || tokens[idx] === "/") {
        const op = tokens[idx++];
        const right = parseFactor();
        if (op === "/" && right === 0) throw new Error("Division by zero");
        left = op === "*" ? left * right : left / right;
      }
      return left;
    };
    const parseFactor = (): number => {
      if (tokens[idx] === "(") {
        idx++;
        const v = parseExpr();
        if (tokens[idx] !== ")") throw new Error("Mismatched parens");
        idx++;
        return v;
      }
      if (tokens[idx] === "-") {
        idx++;
        return -parseFactor();
      }
      const num = Number(tokens[idx++]);
      if (!Number.isFinite(num)) throw new Error("Invalid number");
      return num;
    };
    const result = parseExpr();
    if (idx !== tokens.length || !Number.isFinite(result)) return null;
    return Number(result.toFixed(6));
  } catch {
    return null;
  }
}

export async function searchWebFree(query: string): Promise<string | null> {
  // 1. DuckDuckGo Instant Answer JSON API (reliable from server & mobile IPs)
  try {
    const ddgApi = await fetch(
      `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`,
      { signal: AbortSignal.timeout(7000) }
    );
    if (ddgApi.ok) {
      const data = (await ddgApi.json()) as {
        AbstractText?: string;
        AbstractURL?: string;
        Heading?: string;
        RelatedTopics?: Array<{
          Text?: string;
          FirstURL?: string;
          Topics?: Array<{ Text?: string; FirstURL?: string }>;
        }>;
      };
      const lines: string[] = [];
      if (data.AbstractText?.trim()) {
        const src = data.AbstractURL ? ` (${data.AbstractURL})` : "";
        lines.push(`1. ${data.Heading || query}${src}\n   ${data.AbstractText.trim().slice(0, 240)}`);
      }
      const flatTopics: Array<{ Text?: string; FirstURL?: string }> = [];
      for (const item of data.RelatedTopics ?? []) {
        if (item.Text && item.FirstURL) flatTopics.push(item);
        else if (Array.isArray(item.Topics)) flatTopics.push(...item.Topics);
      }
      for (const topic of flatTopics) {
        if (lines.length >= 4) break;
        if (topic.Text && topic.FirstURL) {
          lines.push(
            `${lines.length + 1}. ${topic.Text.slice(0, 180)} (${topic.FirstURL})`
          );
        }
      }
      if (lines.length > 0) return lines.join("\n");
    }
  } catch {
    // Fall through to Wikipedia / DDG Lite
  }

  // 2. Wikipedia OpenSearch JSON fallback
  try {
    const wikiResp = await fetch(
      `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(query)}&limit=4&format=json`,
      {
        headers: { "User-Agent": "JARVIS-Assistant/3.0" },
        signal: AbortSignal.timeout(7000),
      }
    );
    if (wikiResp.ok) {
      const tuple = (await wikiResp.json()) as [string, string[], string[], string[]];
      const titles = Array.isArray(tuple?.[1]) ? tuple[1] : [];
      const urls = Array.isArray(tuple?.[3]) ? tuple[3] : [];
      const lines = titles
        .slice(0, 4)
        .map((title, idx) => `${idx + 1}. ${title}${urls[idx] ? ` (${urls[idx]})` : ""}`);
      if (lines.length > 0) return lines.join("\n");
    }
  } catch {
    // Fall through to DDG Lite
  }

  // 3. DuckDuckGo Lite HTML (only when HTTP 200 without bot challenge)
  try {
    const resp = await fetch(
      `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`,
      {
        headers: {
          "User-Agent": "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Safari/537.36",
        },
        signal: AbortSignal.timeout(7000),
      }
    );
    if (resp.status !== 200) return null;
    const html = await resp.text();
    const linkMatches = Array.from(
      html.matchAll(/<a[^>]*rel="nofollow"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)
    );
    const snippetMatches = Array.from(
      html.matchAll(/<td[^>]*class="result-snippet"[^>]*>([\s\S]*?)<\/td>/gi)
    ).map((m) => m[1].replace(/<[^>]*>/g, "").trim());

    const lines: string[] = [];
    for (let i = 0; i < linkMatches.length && lines.length < 4; i++) {
      const href = linkMatches[i][1];
      const title = linkMatches[i][2].replace(/<[^>]*>/g, "").trim();
      if (!title || href.startsWith("/")) continue;
      const snippet = snippetMatches[lines.length]
        ? `\n   ${snippetMatches[lines.length].slice(0, 180)}`
        : "";
      lines.push(`${lines.length + 1}. ${title} (${href})${snippet}`);
    }
    return lines.length > 0 ? lines.join("\n") : null;
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Custom HTTPS Endpoint Connector + SSRF Guard + Connection Tester           */
/* (ported from EndpointConfig.kt + HttpChatClient.kt + AiGateway.kt)         */
/* -------------------------------------------------------------------------- */

function isPrivateOrBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    return true;
  }

  const ipVersion = net.isIP(host);
  if (ipVersion === 4) {
    const parts = host.split(".").map(Number);
    if (parts[0] === 127 || parts[0] === 10 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
  } else if (ipVersion === 6) {
    if (
      host === "::1" ||
      host.startsWith("fe80:") ||
      host.startsWith("fc") ||
      host.startsWith("fd") ||
      host.startsWith("::ffff:127.") ||
      host.startsWith("::ffff:10.") ||
      host.startsWith("::ffff:192.168.") ||
      host.startsWith("::ffff:169.254.")
    ) {
      return true;
    }
  }
  return false;
}

export function validateEndpointUrl(endpoint: string): string | null {
  const trimmed = endpoint.trim();
  if (!trimmed) return null;
  if (trimmed.length > 4096) {
    return "Endpoint URL is too long.";
  }
  try {
    const testUrl = trimmed
      .replace("YOUR_PROMPT_HERE", "test")
      .replace("{prompt}", "test");
    const parsed = new URL(testUrl);
    if (parsed.protocol !== "https:") {
      return "Custom endpoint must start with https://";
    }
    if (parsed.username || parsed.password || parsed.hash) {
      return "Endpoint URL must not contain embedded credentials or fragments.";
    }
    if (!parsed.hostname || isPrivateOrBlockedHost(parsed.hostname)) {
      return "Private, loopback, or internal network hosts are not allowed.";
    }
    return null;
  } catch {
    return "Enter a valid HTTPS chat endpoint URL.";
  }
}

/** DEV STYLE tolerant reply decoder (ported from HttpChatClient.kt) */
export function decodeCustomReply(raw: string): string {
  let text = raw.trim();
  if (!text || text.startsWith("<")) {
    throw new Error("Endpoint did not return a valid chat response.");
  }
  if (text.startsWith("```")) {
    const nl = text.indexOf("\n");
    const endFence = text.lastIndexOf("```");
    if (nl > 0 && endFence > nl) {
      text = text.slice(nl + 1, endFence).trim();
    }
  }
  if (!text.startsWith("{") && !text.startsWith("[") && !text.startsWith('"')) {
    return text;
  }
  const parsed = JSON.parse(text);
  if (typeof parsed === "string") {
    if (!parsed.trim()) throw new Error("Endpoint returned an empty reply.");
    return parsed.trim();
  }
  const obj = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!obj || typeof obj !== "object") {
    throw new Error("Unsupported custom endpoint response format.");
  }
  if (typeof obj.error === "string" && obj.error.trim()) {
    throw new Error("Endpoint rejected the request. Check endpoint settings.");
  }
  const compatible =
    obj.choices?.[0]?.message?.content || obj.choices?.[0]?.text || "";
  if (typeof compatible === "string" && compatible.trim()) {
    return compatible.trim();
  }
  const geminiStyle = obj.candidates?.[0]?.content?.parts?.[0]?.text || "";
  if (typeof geminiStyle === "string" && geminiStyle.trim()) {
    return geminiStyle.trim();
  }
  const ollama = obj.message?.content || "";
  if (typeof ollama === "string" && ollama.trim()) {
    return ollama.trim();
  }
  for (const container of [obj, obj.data].filter(
    (c): c is Record<string, unknown> => Boolean(c && typeof c === "object")
  )) {
    for (const key of [
      "reply",
      "response",
      "answer",
      "output_text",
      "output",
      "text",
      "message",
      "content",
      "result",
      "generated_text",
      "data",
    ]) {
      const val = container[key];
      if (typeof val === "string" && val.trim()) {
        return val.trim();
      }
    }
  }
  throw new Error("Endpoint returned JSON without a text reply.");
}

export async function askCustomEndpoint(prompt: string): Promise<string | null> {
  const endpoint = state.connector.customEndpoint.trim();
  if (!endpoint || validateEndpointUrl(endpoint)) return null;

  const model = state.connector.customModel.trim();
  const timeoutMs = state.connector.timeoutMs || 15000;
  const retries = state.connector.retryCount ?? 1;

  return withRetry(async () => {
    if (endpoint.includes("YOUR_PROMPT_HERE") || endpoint.includes("{prompt}")) {
      const url = endpoint
        .replace("YOUR_PROMPT_HERE", encodeURIComponent(prompt))
        .replace("{prompt}", encodeURIComponent(prompt));
      const resp = await fetch(url, {
        redirect: "error",
        headers: { Accept: "text/plain, application/json" },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!resp.ok) throw new Error(`Custom endpoint returned HTTP ${resp.status}`);
      const rawText = await resp.text();
      return cleanReply(decodeCustomReply(rawText));
    }

    const resp = await fetch(endpoint, {
      method: "POST",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/plain, application/json",
      },
      body: JSON.stringify({
        ...(model ? { model } : {}),
        messages: [
          { role: "system", content: generateJarvisSystemPrompt(prompt) },
          { role: "user", content: prompt },
        ],
        prompt,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!resp.ok) throw new Error(`Custom endpoint returned HTTP ${resp.status}`);
    const rawText = await resp.text();
    return cleanReply(decodeCustomReply(rawText));
  }, retries);
}

export async function testCustomEndpointConnection(): Promise<{
  configured: boolean;
  ok: boolean;
  latencyMs: number | null;
  status: string;
}> {
  const endpoint = state.connector.customEndpoint.trim();
  if (!endpoint) {
    return {
      configured: false,
      ok: false,
      latencyMs: null,
      status: "Not configured",
    };
  }
  const validationErr = validateEndpointUrl(endpoint);
  if (validationErr) {
    return {
      configured: true,
      ok: false,
      latencyMs: null,
      status: validationErr,
    };
  }

  const start = Date.now();
  try {
    await askCustomEndpoint("Reply with OK.");
    return {
      configured: true,
      ok: true,
      latencyMs: Date.now() - start,
      status: "Connected",
    };
  } catch (err: unknown) {
    return {
      configured: true,
      ok: false,
      latencyMs: Date.now() - start,
      status: err instanceof Error ? err.message : "Endpoint unreachable",
    };
  }
}

/* -------------------------------------------------------------------------- */
/* State Getters & Setters                                                    */
/* -------------------------------------------------------------------------- */

export function getJarvisState() {
  return {
    personality: state.personality,
    connector: state.connector,
    voiceConfig: state.voiceConfig,
    memories: state.memories,
    skills: state.skills,
    mcpServers: state.mcpServers,
    integrations: getIntegrationsStatus(state.connector.geminiModel),
    chatHistory: state.chatHistory,
    commandHistory: state.commandHistory,
    emotion: getCurrentEmotion(),
    owner: state.owner,
  };
}

export function getIntegrationsOverview() {
  return getIntegrationsStatus(state.connector.geminiModel);
}

export async function testSingleIntegration(id: string): Promise<{
  ok: boolean;
  text: string;
}> {
  if (id === "github") return queryGitHubSummary();
  if (id === "vercel") return queryVercelSummary();
  if (id === "cloudflare") return queryCloudflareSummary();
  return { ok: false, text: "Unsupported integration." };
}

export function addCustomSkill(input: {
  name: string;
  trigger: string;
  description?: string;
  instructions?: string;
  webhookUrl?: string;
}): { ok: boolean; error?: string; skill?: CustomSkill; skills: CustomSkill[] } {
  const name = (input.name || "").trim();
  const trigger = (input.trigger || "").trim();
  if (!name || !trigger) {
    return { ok: false, error: "Skill name and trigger are required.", skills: state.skills };
  }
  const webhookUrl = (input.webhookUrl || "").trim();
  if (webhookUrl) {
    const err = validatePublicHttpsUrl(webhookUrl);
    if (err) return { ok: false, error: err, skills: state.skills };
  }
  const skill: CustomSkill = {
    id: `skill-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: name.slice(0, 60),
    trigger: trigger.slice(0, 60),
    description: (input.description || "").trim().slice(0, 200),
    instructions: (input.instructions || "").trim().slice(0, 1200),
    webhookUrl: webhookUrl || undefined,
    enabled: true,
    createdAt: new Date().toLocaleDateString(),
  };
  state.skills.push(skill);
  if (state.skills.length > 40) state.skills = state.skills.slice(-40);
  saveState();
  return { ok: true, skill, skills: state.skills };
}

export function toggleCustomSkill(id: string): CustomSkill[] {
  state.skills = state.skills.map((s) =>
    s.id === id ? { ...s, enabled: !s.enabled } : s
  );
  saveState();
  return state.skills;
}

export function deleteCustomSkill(id: string): CustomSkill[] {
  state.skills = state.skills.filter((s) => s.id !== id);
  saveState();
  return state.skills;
}

export async function addMcpServer(input: {
  name: string;
  url: string;
}): Promise<{ ok: boolean; error?: string; server?: McpServerItem; mcpServers: McpServerItem[] }> {
  const name = (input.name || "").trim();
  const url = (input.url || "").trim();
  if (!name || !url) {
    return { ok: false, error: "MCP server name and HTTPS URL are required.", mcpServers: state.mcpServers };
  }
  const urlErr = validatePublicHttpsUrl(url);
  if (urlErr) {
    return { ok: false, error: urlErr, mcpServers: state.mcpServers };
  }

  let tools: McpServerItem["tools"] = [];
  let lastError: string | undefined;
  try {
    tools = await discoverMcpTools(url);
  } catch (err: unknown) {
    lastError = err instanceof Error ? err.message : "Could not sync tools immediately";
  }

  const server: McpServerItem = {
    id: `mcp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: name.slice(0, 60),
    url,
    enabled: true,
    tools,
    lastSyncAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    lastError,
  };
  state.mcpServers.push(server);
  if (state.mcpServers.length > 20) state.mcpServers = state.mcpServers.slice(-20);
  saveState();
  return { ok: true, server, mcpServers: state.mcpServers };
}

export async function syncMcpServer(id: string): Promise<{
  ok: boolean;
  error?: string;
  mcpServers: McpServerItem[];
}> {
  const target = state.mcpServers.find((s) => s.id === id);
  if (!target) {
    return { ok: false, error: "MCP server not found.", mcpServers: state.mcpServers };
  }
  try {
    const tools = await discoverMcpTools(target.url);
    target.tools = tools;
    target.lastSyncAt = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    target.lastError = undefined;
    saveState();
    return { ok: true, mcpServers: state.mcpServers };
  } catch (err: unknown) {
    target.lastError = err instanceof Error ? err.message : "Sync failed";
    saveState();
    return { ok: false, error: target.lastError, mcpServers: state.mcpServers };
  }
}

export function deleteMcpServer(id: string): McpServerItem[] {
  state.mcpServers = state.mcpServers.filter((s) => s.id !== id);
  saveState();
  return state.mcpServers;
}

export async function executeTerminalCommand(cmd: string) {
  return runSafeTerminalCommand(cmd, {
    geminiModel: state.connector.geminiModel,
    memoriesCount: state.memories.length,
    skills: state.skills,
    mcpServers: state.mcpServers,
    searchWeb: searchWebFree,
    evalMath: safeEvalArithmetic,
  });
}

export function updatePersonality(
  next: Partial<PersonalityProfile>
): PersonalityProfile {
  state.personality = {
    ...state.personality,
    ...next,
    customPrompt: sanitizeCustomPrompt(
      typeof next.customPrompt === "string"
        ? next.customPrompt
        : state.personality.customPrompt
    ),
  };
  saveState();
  return state.personality;
}

export function updateConnector(next: Partial<ConnectorConfig>): {
  ok: boolean;
  error?: string;
  connector: ConnectorConfig;
} {
  if (typeof next.customEndpoint === "string") {
    const err = validateEndpointUrl(next.customEndpoint);
    if (err) {
      return { ok: false, error: err, connector: state.connector };
    }
  }
  state.connector = sanitizeConnector({
    ...state.connector,
    ...next,
  });
  saveState();
  return { ok: true, connector: state.connector };
}

export function updateVoiceConfig(next: Partial<VoiceConfig>): VoiceConfig {
  state.voiceConfig = sanitizeVoiceConfig({
    ...state.voiceConfig,
    ...next,
  });
  saveState();
  return state.voiceConfig;
}

/** BackupManager (ported from BackupManager.kt — never exports API keys or secrets). */
export function exportBackupSnapshot() {
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    personality: state.personality,
    connector: state.connector,
    voiceConfig: state.voiceConfig,
    memories: state.memories,
    skills: state.skills,
    mcpServers: state.mcpServers,
  };
}

export function restoreBackupSnapshot(payload: unknown): {
  ok: boolean;
  error?: string;
} {
  if (!payload || typeof payload !== "object") {
    return { ok: false, error: "Invalid backup JSON." };
  }
  const obj = payload as Record<string, unknown>;
  if (obj.connector && typeof obj.connector === "object") {
    const ep = (obj.connector as Partial<ConnectorConfig>).customEndpoint;
    if (typeof ep === "string") {
      const err = validateEndpointUrl(ep);
      if (err) return { ok: false, error: err };
    }
    state.connector = sanitizeConnector(obj.connector as Partial<ConnectorConfig>);
  }
  if (obj.personality && typeof obj.personality === "object") {
    updatePersonality(obj.personality as Partial<PersonalityProfile>);
  }
  if (obj.voiceConfig && typeof obj.voiceConfig === "object") {
    state.voiceConfig = sanitizeVoiceConfig(obj.voiceConfig as Partial<VoiceConfig>);
  }
  if (Array.isArray(obj.memories)) {
    state.memories = obj.memories
      .filter(
        (m): m is MemoryItem =>
          Boolean(
            m &&
              typeof m === "object" &&
              typeof (m as MemoryItem).text === "string" &&
              (m as MemoryItem).text.trim()
          )
      )
      .slice(-80);
  }
  if (Array.isArray(obj.skills)) {
    state.skills = obj.skills
      .filter(
        (s): s is CustomSkill =>
          Boolean(
            s &&
              typeof s === "object" &&
              typeof (s as CustomSkill).name === "string" &&
              typeof (s as CustomSkill).trigger === "string" &&
              (!(s as CustomSkill).webhookUrl ||
                !validatePublicHttpsUrl((s as CustomSkill).webhookUrl!))
          )
      )
      .slice(-40);
  }
  if (Array.isArray(obj.mcpServers)) {
    state.mcpServers = obj.mcpServers
      .filter(
        (m): m is McpServerItem =>
          Boolean(
            m &&
              typeof m === "object" &&
              typeof (m as McpServerItem).name === "string" &&
              typeof (m as McpServerItem).url === "string" &&
              !validatePublicHttpsUrl((m as McpServerItem).url)
          )
      )
      .slice(-20);
  }
  saveState();
  return { ok: true };
}

export function matchLocalSkillReply(rawText: string): string | null {
  const normalized = normalizeInput(rawText.trim());
  const lower = normalized.toLowerCase();
  for (const skill of state.skills) {
    if (!skill.enabled || !skill.trigger.trim() || !skill.instructions.trim()) continue;
    const trig = skill.trigger.trim().toLowerCase();
    if (lower === trig || lower.startsWith(`${trig} `)) {
      const arg = normalized.slice(trig.length).trim();
      recordCommand(`skill: ${skill.name}`);
      return `[Skill: ${skill.name}]\n${skill.instructions}${arg ? `\nInput: ${arg}` : ""}`;
    }
  }
  return null;
}
