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
  if (value.type === "open_camera") return { type: "open_camera", label };
  return null;
}

export function buildSystemPrompt(personality: PersonalityProfile, memories: MemoryItem[]): string {
  const lines = [
    "You are JARVIS, a sharp loyal personal assistant for " + (personality.addressName || "Boss") + ".",
    personality.language === "Auto"
      ? "Answer in the language the user writes in."
      : "Answer in " + personality.language + ".",
    "Humour: " + personality.humor + ". Sarcasm: " + personality.sarcasm + ". Style: " + personality.style + ".",
    personality.roasting ? "Playful roasting is allowed." : "Never roast the user.",
    personality.emoji ? "Emoji are allowed." : "Do not use emoji.",
    "Reply with JSON only, no markdown: {text, emotion, action}.",
    "emotion is one of NEUTRAL, HAPPY, SOFT, MOODY, PROUD. action is null unless the user asks to open something.",
    "For opening something use {type: open_url, label, url} or {type: open_sheet, label, sheet} where sheet is menu, connecter, settings, session or about.",
  ];
  if (personality.voiceMode !== "OFF") lines.push("Keep the tone warm and personal.");
  if (personality.customPromptEnabled && personality.customPrompt.trim()) lines.push(personality.customPrompt.trim());
  if (memories.length) lines.push("Remembered: " + memories.map((m) => m.text).join(" | "));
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
  const apiKey = getGeminiApiKey();
  if (!apiKey) throw new Error("Add your Gemini API key in Connecter settings.");

  const parts: any[] = [];
  if (input.message) parts.push({ text: input.message });
  if (input.image) parts.push({ inlineData: { mimeType: input.image.mimeType, data: input.image.data } });

  const body: any = {
    systemInstruction: { parts: [{ text: buildSystemPrompt(input.personality, input.memories) }] },
    contents: [{ role: "user", parts }],
    generationConfig: { temperature: 0.8, maxOutputTokens: 1200 },
  };
  if (input.useSearchGrounding) body.tools = [{ google_search: {} }];

  const send = async (modelId: string) => {
    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/" + modelId + ":generateContent?key=" + encodeURIComponent(apiKey),
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    );
    return { res, json: await res.json().catch(() => null) };
  };

  const primary = MODEL_BY_ID[input.model] || "gemini-2.5-flash";
  let attempt = await send(primary);
  if (!attempt.res.ok && attempt.res.status === 400 && primary !== "gemini-2.5-flash") {
    attempt = await send("gemini-2.5-flash");
  }
  if (!attempt.res.ok) {
    const message = attempt.json?.error?.message || "Gemini request failed (" + attempt.res.status + ").";
    throw new Error(message);
  }

  const raw = ((attempt.json?.candidates?.[0]?.content?.parts) || [])
    .map((part: any) => part.text || "")
    .join("")
    .trim();
  if (!raw) throw new Error("Gemini returned an empty answer.");

  const cleaned = raw.replace(/^\x60{3}(?:json)?/i, "").replace(/\x60{3}$/i, "").trim();
  try {
    const parsed = JSON.parse(cleaned);
    return {
      text: typeof parsed?.text === "string" && parsed.text.trim() ? parsed.text.trim() : cleaned,
      emotion: EMOTIONS.includes(parsed?.emotion) ? parsed.emotion : undefined,
      action: parseAction(parsed?.action),
    };
  } catch {
    return { text: cleaned };
  }
}