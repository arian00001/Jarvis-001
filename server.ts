import { quickGreetingReply } from "./server/logic/quickGreetings.ts";
import "dotenv/config";
import express from "express";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer, WebSocket } from "ws";
import { GoogleGenAI, LiveServerMessage, Modality, Session } from "@google/genai";
import {
  addCustomSkill,
  addMcpServer,
  addMemory,
  appendChatTurn,
  askCustomEndpoint,
  cleanReply,
  clearChatHistory,
  consumeReunionGreeting,
  deleteCustomSkill,
  deleteMcpServer,
  deleteMemory,
  executeTerminalCommand,
  exportBackupSnapshot,
  generateJarvisSystemPrompt,
  getCurrentEmotion,
  getIntegrationsOverview,
  getJarvisState,
  matchLocalSkillReply,
  observeEmotion,
  recordSessionExit,
  restoreBackupSnapshot,
  syncMcpServer,
  testCustomEndpointConnection,
  testSingleIntegration,
  toggleCustomSkill,
  tryFastCommandRich,
  updateConnector,
  updatePersonality,
  updateVoiceConfig,
  withRetry,
} from "./server/jarvisEngine.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Live API (BidiGenerateContent) and /voices require v1beta
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const FALLBACK_VOICES = [
  { id: "Zephyr", display_name: "Zephyr", gender: "female", description: "Bright, clear conversational tone" },
  { id: "Puck", display_name: "Puck", gender: "male", description: "Upbeat, energetic assistant voice" },
  { id: "Kore", display_name: "Kore", gender: "female", description: "Firm, composed studio voice" },
  { id: "Charon", display_name: "Charon", gender: "male", description: "Informative, grounded baritone" },
  { id: "Fenrir", display_name: "Fenrir", gender: "male", description: "Expressive, warm tactical tone" },
];

function formatGeminiError(err: unknown): { message: string; isConfigOrQuota: boolean } {
  const raw = err instanceof Error ? err.message : String(err ?? "Unknown error");
  const lower = raw.toLowerCase();

  if (
    lower.includes("free tier is not available") ||
    lower.includes("billing") ||
    lower.includes("1008")
  ) {
    return {
      message:
        "Gemini Live requires a billing-enabled API key for this project. Please select one in Settings > Secrets.",
      isConfigOrQuota: true,
    };
  }
  if (lower.includes("api_key_invalid") || lower.includes("permission_denied") || lower.includes("403")) {
    return {
      message:
        "Your Gemini API key was rejected or lacks permission. Please check your key in Settings > Secrets.",
      isConfigOrQuota: true,
    };
  }
  if (lower.includes("resource_exhausted") || lower.includes("429") || lower.includes("quota")) {
    return {
      message:
        "Gemini API quota exceeded. Please wait a moment or switch to a billing-enabled API key in Settings > Secrets.",
      isConfigOrQuota: true,
    };
  }

  return { message: raw, isConfigOrQuota: false };
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function generateWithGemini(
  cleanMessage: string,
  hasImage: boolean,
  image: { mimeType: string; data: string } | undefined,
  systemPrompt: string
): Promise<{ text: string; modelUsed: string }> {
  const { connector } = getJarvisState();
  const preferredModel = connector.geminiModel || "gemini-4-hydrogen";
  const timeoutMs = connector.timeoutMs || 15000;
  const retries = connector.retryCount ?? 1;

  // Automatic fast-chat model chain (primary + fast fallback)
  const modelChain = Array.from(
    new Set([preferredModel, "gemini-4-hydrogen", "gemini-3.1-flash-lite"])
  );

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];
  if (hasImage && image) {
    parts.push({
      inlineData: {
        mimeType: image.mimeType,
        data: image.data,
      },
    });
  }
  parts.push({
    text: cleanMessage || "Analyze this image and describe what you see.",
  });

  let lastErr: unknown;
  for (const model of modelChain) {
    try {
      const response = await withRetry(
        () =>
          withTimeout(
            ai.models.generateContent({
              model,
              contents: { parts },
              config: {
                systemInstruction: systemPrompt,
                tools: connector.useSearchGrounding ? [{ googleSearch: {} }] : undefined,
              },
            }),
            timeoutMs,
            `Gemini (${model})`
          ),
        retries
      );
      return { text: cleanReply(response.text ?? ""), modelUsed: model };
    } catch (err: unknown) {
      lastErr = err;
      const msg = err instanceof Error ? err.message.toLowerCase() : "";
      if (msg.includes("api_key_invalid") || msg.includes("403")) {
        throw err;
      }
    }
  }

  throw lastErr;
}

const CAPACITOR_ALLOWED_ORIGINS = new Set([
  "capacitor://localhost",
  "http://localhost",
  "https://localhost",
]);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "12mb" }));

  // Allow Capacitor Android APK WebView origin cleanly without wildcard CORS
  app.use("/api", (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && CAPACITOR_ALLOWED_ORIGINS.has(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      if (req.method === "OPTIONS") {
        return res.sendStatus(204);
      }
    }
    return next();
  });

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      configured: Boolean(process.env.GEMINI_API_KEY),
      fastChatReady: Boolean(process.env.GEMINI_API_KEY),
      defaultModel: getJarvisState().connector.geminiModel,
    });
  });

  app.get("/api/voices", async (_req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      return res.json({ voices: FALLBACK_VOICES });
    }
    try {
      const { voices = [] } = await liveAi.voices.list({
        type: ["prebuilt"],
        page_size: 30,
        language_code: ["en-US"],
      });
      if (voices.length === 0) {
        return res.json({ voices: FALLBACK_VOICES });
      }
      const mapped = voices.slice(0, 12).map((v) => ({
        id: v.id,
        display_name: v.display_name || v.id,
        gender: v.gender || "neutral",
        description: v.description || "Preset Gemini Live voice",
      }));
      return res.json({ voices: mapped });
    } catch {
      return res.json({ voices: FALLBACK_VOICES });
    }
  });

  /* ------------------- JARVIS Core State & Memory Routes ------------------- */

  app.get("/api/jarvis/state", (_req, res) => {
    const current = getJarvisState();
    const greeting = consumeReunionGreeting();
    res.json({
      ...current,
      greeting,
      serverConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.post("/api/jarvis/personality", (req, res) => {
    const updated = updatePersonality(req.body ?? {});
    res.json({ personality: updated });
  });

  app.post("/api/jarvis/connector", (req, res) => {
    const result = updateConnector(req.body ?? {});
    if (!result.ok) {
      return res.status(400).json({ error: result.error, connector: result.connector });
    }
    return res.json({ connector: result.connector });
  });

  app.post("/api/jarvis/voice-config", (req, res) => {
    const updated = updateVoiceConfig(req.body ?? {});
    res.json({ voiceConfig: updated });
  });

  app.post("/api/jarvis/test-connection", async (_req, res) => {
    const { connector } = getJarvisState();
    const model = connector.geminiModel || "gemini-4-hydrogen";
    const configured = Boolean(process.env.GEMINI_API_KEY);

    let geminiResult: {
      configured: boolean;
      ok: boolean;
      latencyMs: number | null;
      status: string;
      model: string;
    };

    if (!configured) {
      geminiResult = {
        configured: false,
        ok: false,
        latencyMs: null,
        status: "Missing server GEMINI_API_KEY secret",
        model,
      };
    } else {
      const t0 = Date.now();
      try {
        await withTimeout(
          ai.models.generateContent({
            model,
            contents: "Reply with OK.",
          }),
          Math.min(connector.timeoutMs || 15000, 12000),
          "Gemini connectivity test"
        );
        geminiResult = {
          configured: true,
          ok: true,
          latencyMs: Date.now() - t0,
          status: "Connected",
          model,
        };
      } catch (err: unknown) {
        const formatted = formatGeminiError(err);
        geminiResult = {
          configured: true,
          ok: false,
          latencyMs: Date.now() - t0,
          status: formatted.message,
          model,
        };
      }
    }

    const customResult = await testCustomEndpointConnection();

    res.json({
      gemini: geminiResult,
      custom: customResult,
      testedAt: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
    });
  });

  app.post("/api/jarvis/memory", (req, res) => {
    const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (!text) {
      return res.status(400).json({ error: "Memory text is required." });
    }
    const item = addMemory(text);
    return res.json({ item, memories: getJarvisState().memories });
  });

  app.delete("/api/jarvis/memory/:id", (req, res) => {
    deleteMemory(req.params.id);
    return res.json({ memories: getJarvisState().memories });
  });

  app.delete("/api/jarvis/history", (_req, res) => {
    clearChatHistory();
    res.json({ ok: true });
  });

  app.get("/api/jarvis/backup", (_req, res) => {
    res.json(exportBackupSnapshot());
  });

  app.post("/api/jarvis/restore", (req, res) => {
    const result = restoreBackupSnapshot(req.body);
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    return res.json({ ok: true, state: getJarvisState() });
  });

  app.post("/api/jarvis/exit", (req, res) => {
    const topic = typeof req.body?.topic === "string" ? req.body.topic : "";
    recordSessionExit(topic);
    res.json({ ok: true });
  });

  /* ------------ Integrations, Custom Skills, MCP & Safe Terminal ----------- */

  app.get("/api/jarvis/integrations", (_req, res) => {
    res.json({ integrations: getIntegrationsOverview() });
  });

  app.post("/api/jarvis/integrations/test", async (req, res) => {
    const id = typeof req.body?.id === "string" ? req.body.id : "";
    const result = await testSingleIntegration(id);
    res.json(result);
  });

  app.get("/api/jarvis/skills", (_req, res) => {
    res.json({ skills: getJarvisState().skills });
  });

  app.post("/api/jarvis/skills", (req, res) => {
    const result = addCustomSkill(req.body ?? {});
    if (!result.ok) {
      return res.status(400).json({ error: result.error, skills: result.skills });
    }
    return res.json({ skill: result.skill, skills: result.skills });
  });

  app.post("/api/jarvis/skills/:id/toggle", (req, res) => {
    const skills = toggleCustomSkill(req.params.id);
    res.json({ skills });
  });

  app.delete("/api/jarvis/skills/:id", (req, res) => {
    const skills = deleteCustomSkill(req.params.id);
    res.json({ skills });
  });

  app.get("/api/jarvis/mcp", (_req, res) => {
    res.json({ mcpServers: getJarvisState().mcpServers });
  });

  app.post("/api/jarvis/mcp", async (req, res) => {
    const result = await addMcpServer(req.body ?? {});
    if (!result.ok) {
      return res.status(400).json({ error: result.error, mcpServers: result.mcpServers });
    }
    return res.json({ server: result.server, mcpServers: result.mcpServers });
  });

  app.post("/api/jarvis/mcp/:id/sync", async (req, res) => {
    const result = await syncMcpServer(req.params.id);
    return res.status(result.ok ? 200 : 502).json(result);
  });

  app.delete("/api/jarvis/mcp/:id", (req, res) => {
    const mcpServers = deleteMcpServer(req.params.id);
    res.json({ mcpServers });
  });

  app.post("/api/jarvis/terminal", async (req, res) => {
    const command = typeof req.body?.command === "string" ? req.body.command : "";
    const result = await executeTerminalCommand(command);
    res.json(result);
  });

  /* --------------------------- Multimodal Chat ---------------------------- */

  app.post("/api/chat", async (req, res) => {
    const { message, image, timezone, tzOffsetMinutes } = req.body ?? {};
    const cleanMessage = typeof message === "string" ? message.trim() : "";
    const hasImage =
      Boolean(image && typeof image.data === "string" && typeof image.mimeType === "string");

    if (!cleanMessage && !hasImage) {
      return res.status(400).json({ error: "A message or image is required." });
    }

    if (cleanMessage) {
      observeEmotion(cleanMessage);
      appendChatTurn("user", cleanMessage, "text");
    } else if (hasImage) {
      appendChatTurn("user", "Attached image", "text");
    }

    // 0. Greetings are answered in one step (port of QuickGreetings.kt)
    if (cleanMessage && !hasImage) {
      const greeting = quickGreetingReply(cleanMessage);
      if (greeting) {
        appendChatTurn("assistant", greeting, "text");
        return res.json({
          text: greeting,
          emotion: getCurrentEmotion(),
          memories: getJarvisState().memories,
          provider: "greeting",
        });
      }
    }

    // 1. Fast command router (apps, github/vercel/cf, terminal, mcp, skills, search, remember/forget, BTC/USD/time/weather)
    if (cleanMessage && !hasImage) {
      const fastResult = await tryFastCommandRich(cleanMessage, {
        timezone: typeof timezone === "string" ? timezone : undefined,
        tzOffsetMinutes:
          typeof tzOffsetMinutes === "number" ? tzOffsetMinutes : undefined,
      });
      if (fastResult) {
        appendChatTurn("assistant", fastResult.text, "text");
        const snapshot = getJarvisState();
        return res.json({
          text: fastResult.text,
          action: fastResult.action,
          emotion: snapshot.emotion,
          memories: snapshot.memories,
          provider: "fast-command",
        });
      }
    }

    const jarvisState = getJarvisState();
    const systemPrompt = generateJarvisSystemPrompt(cleanMessage);
    const hasCustomEndpoint = Boolean(jarvisState.connector.customEndpoint.trim());
    const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY);
    const preferCustom =
      jarvisState.connector.primaryProvider === "custom" &&
      !hasImage &&
      hasCustomEndpoint;

    // 2A. If Custom HTTPS Endpoint is selected as primary (text turns)
    if (preferCustom) {
      try {
        const customReply = await askCustomEndpoint(cleanMessage);
        if (customReply) {
          appendChatTurn("assistant", customReply, "text");
          return res.json({
            text: customReply,
            emotion: getCurrentEmotion(),
            memories: getJarvisState().memories,
            provider: "custom",
          });
        }
      } catch {
        // Automatic failover to Gemini below
      }
    }

    // 2B. Primary / Failover Gemini brain (with configurable model, timeout & retry)
    if (hasGeminiKey) {
      try {
        const { text: replyText, modelUsed } = await generateWithGemini(
          cleanMessage,
          hasImage,
          hasImage ? image : undefined,
          systemPrompt
        );
        appendChatTurn("assistant", replyText, "text");
        return res.json({
          text: replyText,
          emotion: getCurrentEmotion(),
          memories: getJarvisState().memories,
          provider: modelUsed,
        });
      } catch (err: unknown) {
        // Automatic failover to Custom HTTPS endpoint (from AiGateway.kt)
        if (!hasImage && hasCustomEndpoint && !preferCustom) {
          try {
            const customReply = await askCustomEndpoint(cleanMessage);
            if (customReply) {
              appendChatTurn("assistant", customReply, "text");
              return res.json({
                text: customReply,
                emotion: getCurrentEmotion(),
                memories: getJarvisState().memories,
                provider: "custom-fallback",
              });
            }
          } catch {
            // Fall through to formatted Gemini error
          }
        }

        const formatted = formatGeminiError(err);
        if (formatted.isConfigOrQuota && cleanMessage && !hasImage) {
          const skillFallback = matchLocalSkillReply(cleanMessage);
          if (skillFallback) {
            appendChatTurn("assistant", skillFallback, "text");
            return res.json({
              text: skillFallback,
              emotion: getCurrentEmotion(),
              memories: getJarvisState().memories,
              provider: "skill-fallback",
            });
          }
        }
        if (!formatted.isConfigOrQuota) {
          console.error("Chat error:", err);
        }
        return res
          .status(formatted.isConfigOrQuota ? 402 : 500)
          .json({ error: formatted.message });
      }
    }

    // 3. Custom HTTPS endpoint fallback when no Gemini key is configured
    if (!hasImage && hasCustomEndpoint) {
      try {
        const customReply = await askCustomEndpoint(cleanMessage);
        if (customReply) {
          appendChatTurn("assistant", customReply, "text");
          return res.json({
            text: customReply,
            emotion: getCurrentEmotion(),
            memories: getJarvisState().memories,
            provider: "custom",
          });
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Custom endpoint failed.";
        return res.status(502).json({ error: msg });
      }
    }

    return res.status(503).json({
      error: "Gemini API key is not configured in Settings > Secrets.",
    });
  });

  /* --------------------------- Gemini Live Bridge ------------------------- */

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: "/api/live" });

  wss.on("connection", (clientWs: WebSocket) => {
    let liveSession: Session | null = null;
    let closed = false;
    let setupCompleted = false;
    let liveUserTurn = "";
    let liveAssistantTurn = "";

    const flushVoiceTurns = () => {
      if (liveUserTurn.trim()) {
        appendChatTurn("user", liveUserTurn, "voice");
        liveUserTurn = "";
      }
      if (liveAssistantTurn.trim()) {
        appendChatTurn("assistant", liveAssistantTurn, "voice");
        liveAssistantTurn = "";
      }
    };

    const sendToClient = (payload: Record<string, unknown>) => {
      if (!closed && clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    clientWs.on("message", async (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString());

        if (msg.type === "start") {
          if (!process.env.GEMINI_API_KEY) {
            sendToClient({
              type: "error",
              message: "Gemini API key is missing. Add GEMINI_API_KEY in Settings > Secrets.",
            });
            clientWs.close();
            return;
          }

          const voiceName =
            typeof msg.voiceName === "string" && msg.voiceName ? msg.voiceName : "Zephyr";
          const systemInstruction = generateJarvisSystemPrompt();

          liveSession = await liveAi.live.connect({
            model: "gemini-4-live",
            config: {
              responseModalities: [Modality.AUDIO],
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
              systemInstruction,
            },
            callbacks: {
              onmessage: (message: LiveServerMessage) => {
                const content = message.serverContent;
                if (content?.interrupted) {
                  flushVoiceTurns();
                  sendToClient({ type: "interrupted" });
                }
                if (content?.inputTranscription?.text) {
                  const mood = observeEmotion(content.inputTranscription.text);
                  liveUserTurn += content.inputTranscription.text;
                  sendToClient({
                    type: "inputTranscript",
                    text: content.inputTranscription.text,
                    emotion: mood,
                  });
                }
                if (content?.outputTranscription?.text) {
                  liveAssistantTurn += content.outputTranscription.text;
                  sendToClient({
                    type: "outputTranscript",
                    text: content.outputTranscription.text,
                  });
                }
                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    sendToClient({
                      type: "audio",
                      data: part.inlineData.data,
                    });
                  }
                }
                if (content?.turnComplete) {
                  flushVoiceTurns();
                  sendToClient({ type: "turnComplete" });
                }
              },
              onerror: (err: unknown) => {
                const formatted = formatGeminiError(err);
                if (!formatted.isConfigOrQuota) {
                  console.error("Gemini Live error:", err);
                }
                sendToClient({ type: "error", message: formatted.message });
              },
              onclose: (event) => {
                flushVoiceTurns();
                if (!setupCompleted && event?.reason) {
                  const formatted = formatGeminiError(event.reason);
                  sendToClient({ type: "error", message: formatted.message });
                } else {
                  sendToClient({ type: "closed" });
                }
              },
            },
          });

          setupCompleted = true;
          sendToClient({ type: "ready" });
          return;
        }

        if (!liveSession) return;

        if (msg.type === "audio" && typeof msg.data === "string") {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: "audio/pcm;rate=16000" },
          });
        } else if (msg.type === "text" && typeof msg.text === "string") {
          observeEmotion(msg.text);
          appendChatTurn("user", msg.text, "voice");
          liveSession.sendRealtimeInput({ text: msg.text });
        } else if (
          msg.type === "image" &&
          typeof msg.data === "string" &&
          typeof msg.mimeType === "string"
        ) {
          liveSession.sendRealtimeInput({
            video: { data: msg.data, mimeType: msg.mimeType },
          });
          if (typeof msg.text === "string" && msg.text.trim()) {
            observeEmotion(msg.text.trim());
            appendChatTurn("user", msg.text.trim(), "voice");
            liveSession.sendRealtimeInput({ text: msg.text.trim() });
          }
        } else if (msg.type === "contextUpdate") {
          liveSession.sendContextUpdate({
            systemInstruction: generateJarvisSystemPrompt(),
          });
        }
      } catch (err: unknown) {
        const formatted = formatGeminiError(err);
        if (!formatted.isConfigOrQuota) {
          console.error("WS message handler error:", err);
        } else {
          console.warn("Gemini Live config/billing notice:", formatted.message);
        }
        sendToClient({ type: "error", message: formatted.message });
      }
    });

    clientWs.on("close", () => {
      closed = true;
      flushVoiceTurns();
      try {
        liveSession?.close();
      } catch {
        // Ignore close errors
      }
      liveSession = null;
    });
  });

  if (process.env.NODE_ENV === "production") {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`JARVIS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
