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

export function buildSystemPrompt(
  personality: PersonalityProfile,
  memories: MemoryItem[]
): string {
  const lines = [
    "You are JARVIS, a sharp, loyal personal assistant for " +
      (personality.addressName || "Boss") +
      ".",
    personality.language === "Auto"
      ? "Answer in the language the user writes in."
      : "Answer in " + personality.language + ".",
    "Humour: " + personality.humor + ". Sarcasm: " + personality.sarcasm + ". Reply style: " + personality.style + ".",
    personality.roasting ? "Playful roasting is allowed." : "Never roast the user.",
    personality.emoji ? "Emoji are allowed." : "Do not use emoji.",
    "Answer with JSON only, no markdown fences: {\"text\": string, \"emotion\": one of NEUTRAL, HAPPY, SOFT, MOODY, PROUD, \"action\": null}.",
    "Set action only when the user asks to open something: {\"type\":\"open_url\",\"label\":string,\"url\":\"https://...\"} or {\"type\":\"open_sheet\",\"label\": string, \"sheet\": \"menu\"|\"connecter\"|"settings\"|\"session\"|\"about\"}.",
    "Keep answers short and concrete.",
  ];
  if (personality.voiceMode !== "OFF") {
    lines.push("Speak warmly, in " + personality.voiceMode.toLowerCase() + " mode.");
  }
  if (personality.customPromptEnabled && personality.customPrompt.trim()) {
    lines.push("Owner custom instructions: " + personality.customPrompt.trim());
  }
  if (memories.length) {
    lines.push(
      "What you remember about the user: " +
        memories
          .slice(0, 12)
          .map((m) => m.category + " - " + m.text)
          .join(" | ")
    );
  }
  return lines.join("\n");
}

function parseAction(raw: unknown): HudAction | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const item = raw as Record<string, unknown>;
  if (item.type === "open_url" && typeof item.url === "string") {
    return {
      type: "open_url",
      label: String(item.label || "Open link"),
      url: item.url,
    };
  }
  if (item.type === "open_sheet" && typeof item.sheet === "string") {
    return {
      type: "open_sheet",
      label: typeof item.label === "string" ? item.label : "Open panel",
      sheet: item.sheet as HudAction["sheet"],
      subTab: typeof item.subTab === "string" ? item.subTab : undefined,
    };
  }
  if (item.type === "open_camera") {
    return { type: "open_camera", label: typeof item.label === "string" ? item.label : "Camera" };
  }
  return null;
}

export interface DirectChatReply {
  text: string;
  emotion?: string;
  action?: HudAction;
}

export async function directGeminiChat(args: {
  message: string;
  image?: { data: string; mimeType: string } | null;
  personality: PersonalityProfile;
  memories: MemoryItem[];
  model: string;
  useSearchGrounding: boolean;
}): Promise<DirectChatReply> {
  const key = getGeminiApiKey();
  if (!key) throw new Error("Add your Gemini API key in Connecter settings.");

  const parts: Array<Record<string, unknown>> = [];
  if (args.message) parts.push({ text: args.message });
  if (args.image) {
    parts.push({ inlineData: { mimeType: args.image.mimeType, data: args.image.src } });
  }

  const payload: Record<string, unknown> = {
    systemInstruction: {
      parts: [{ text: buildSystemPrompt(args.personality, args.memories) }],
    },
    contents: [{ role: "user", parts }],
    generationConfig: { temperature: 0.8, maxOutputTokens: 1200 },
  };
  if (args.useSearchGrounding) {
    payload.tools = [{ google_search: {} }];
  }

  const model = MODEL_BY_ID[args.model] || "gemini-2.5-flash";
  const call = (modelId: string) =>
    fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/" +
        model +
        ":generateContent?key=" +
        encodeURIComponent(getGeminiApiKey()),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    ).then(async (res) => ({ res, payload: await res.json().catch(() => null) }));

  let result = await call(model);
  if (!result.res.ok && (result.res.status === 404 || result.res.status === 400)) {
    const retry = await call("gemini-2.5-flash");
    if (retry.res.ok) result = retry;
  }

  if (!result.res.ok) {
    const reason = result.payload?.error?.message || "Gemini request failed (" + result.res.status + ").";
    throw new Error(reason);
  }

  const candidate = result.payload?.candidates?.[0];
  const raw = (candidate?.content?.parts || [])
    .map((part: { text?: string }) => part.text || "")
    .join("")
    .trim();
  if (!raw) throw new Error("Gemini returned an empty answer.");

  const cleaned = raw.replace(/^\`\`\`(?:json)?/i, "").replace(/\`\`\`$/, "").trim();
  try {
    const parsed = JSON.parse(cleaned);
    const emotion = EMOTIONS.includes(parsed?.emotion) ? parsed.emotion : undefined;
    return {
      text: typeof parsed?.text === "string" && parsed.text.trim() ? parsed.text.trim() : cleaned,
      emotion,
      action: parseAction(parsed?.action) || undefined,
    };
  } catch {
    return { text: cleaned };
  }
}
