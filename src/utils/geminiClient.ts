import type { HudAction, MemoryItem, PersonalityProfile } from "../types";

const STORAGE_KEY = "jarvis_gemini_api_key";

export function getGeminiApiKey(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem(STORAGE_KEY)?.trim() || "";
}

export function setGeminiApiKey(key: string) {
  if (typeof window === "undefined") return;
  const cleaned = key.trim();
  if (cleaned) localStorage.setItem(STORAGE_KEY, cleaned);
  else localStorage.removeItem(STORAGE_KEY);
}

const MODEL_BY_ID: Record<string, string> = {
  "gemini-4-hydrogen": "gemini-2.5-flash",
  "gemini-3.1-flash-lite": "gemini-2.5-flash-lite",
  "gemini-4-neon": "gemini-2.5-pro",
};

const EMOTIONS = ["NEUTRAL", "HAPPY", "SOFT", "MOODY", "PROUD"];

export interface DirectChatReply {
  text: string;
  emotion?: string;
  action?: HudAction | null;
}

function parseAction(value: any): HudAction | null {
  if (!value || typeof value !== "object") return null;
  const label = typeof value.label === "string" ? value.label : "Open";
  if (value.type === "open_url" && typeof value.url === "string") {
    return { type: "open_url", label, url: value.url };
  }
  if (value.type === "open_sheet" && typeof value.sheet === "string") {
    return { type: "open_sheet", label, sheet: value.sheet };
  }
  if (value.type === "open_camera") {
    return { type: "open_camera", label };
  }
  return null;
}

export function buildSystemPrompt(
  personality: PersonalityProfile,
  memories: MemoryItem[]
): string {
  const lines = [
    "You are JARVIS, a sharp, loyal personal assistant for " + (personality.addressName || "Boss") + ".",
    personality.language === "Auto"
      ? "Answer in the language the user writes in."
      : "Answer in " + personality.language + ".",
    "Humour: " + personality.humor + ". Sarcasm: " + personality.sarcasm + ". Reply style: " + personality.style + ".",
    personality.roasting ? "Playful roasting is allowed." : "Never roast the user.",
    personality.emoji ? "Emoji are allowed." : "Do not use emoji.",
    "Answer with JSON only, no markdown fences: {\"text\": string, \"emotion\": \"NEUTRAL\" | \"HAPPY\" | \"SOFT\" | \"MOODY\" | \"PROUD\", \"action\": null}",
    "Set action only when the user asks to open something: {\"type\": \"open_url\", \"label\": string, \"url\": \"https://...\"} or {\"type\": \"open_sheet\", \"label\": string, \"sheet\": \"menu\" | \"connecter\" | \"settings\" | \"session\" | \"about\"}.",
  ];
  if (personality.voiceMode !== "OFF") {
    lines.push("Keep the tone warm and personal.");
  }
  if (personality.customPromptEnabled && personality.customPrompt.trim()) {
    lines.push(personality.customPrompt.trim());
  }
  if (memories.length) {
    lines.push("Things you remember about the user: " + memories.map((m) => m.text).join(" | "));
  }
  return lines.join("\n");
}

export async function directGeminiChat(input: {
  message: string;
  image?: { data: string; mimeType: string } | null;
  personality: PersonalityProfile;
  memories: MemoryItem[];
  model: string;
  useSearchGrounding: boolean;
}): Promise<DirectChatReply> {
  if (!getGeminiApiKey()) {
    throw new Error("Add your Gemini API key in Connecter settings.");
  }

  const parts: any[] = [];
  if (input.message) parts.push({ text: input.message });
  if (input.image) {
    parts.push({ inlineData: { mimeType: input.image.mimeType, data: input.image.data } });
  }

  const body: any = {
    systemInstruction: { parts: [{ text: buildSystemPrompt(input.personality, input.memories) }] },
    contents: [{ role: "user", parts }],
    generationConfig: { temperature: 0.8, maxOutputTokens: 1200 },
  };
  if (input.useSearchGrounding) body.tools = [{ google_search: {} }];

  const send = async (modelId: string) => {
    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/" +
        modelId +
        ":generateContent?key=" +
        encodeURIComponent(getGeminiApiKey()),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }
    );
    return { res, json: await res.json().catch(() => null) };
  };

  const primaryModel = MODEL_BY_ID[input.model] || "gemini-2.5-flash";
  let attempt = await send(sendSafe);
  ...
