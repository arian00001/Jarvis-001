import { useCallback, useEffect, useRef, useState } from "react";
import {
  ImagePlus,
  Link2,
  Loader2,
  Menu,
  MessageSquare,
  Mic,
  MicOff,
  Send,
  Settings,
  X,
} from "lucide-react";
import { HoloAvatar } from "./components/HoloAvatar";
import { HudSheet } from "./components/HudSheet";
import {
  AttachedImage,
  ConnectionTestResult,
  ConnectorConfig,
  CustomSkill,
  EmotionMood,
  HudAction,
  HudSheetType,
  IntegrationStatusItem,
  LiveStatus,
  McpServerItem,
  MemoryItem,
  OwnerInfo,
  PersonalityProfile,
  TranscriptMessage,
  VoiceConfig,
  VoiceOption,
} from "./types";
import { decodePcm24kToBuffer, floatTo16BitPcmBase64 } from "./utils/audio";
import { apiUrl, liveWsUrl } from "./utils/api";
import { isStopCommand } from "./utils/voiceIntelligence";
import { directGeminiChat, getGeminiApiKey } from "./utils/geminiClient";
import { useKeyboardInset } from "./hooks/useKeyboardInset";
import {
  executeHudAction,
  isSafeActionHref,
  resolvePlatformActionHref,
} from "./utils/appLauncher";

interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

const DEFAULT_PERSONALITY: PersonalityProfile = {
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

const DEFAULT_CONNECTOR: ConnectorConfig = {
  primaryProvider: "gemini",
  geminiModel: "gemini-4-hydrogen",
  customEndpoint: "",
  customModel: "",
  useSearchGrounding: true,
  timeoutMs: 15000,
  retryCount: 1,
};

const DEFAULT_VOICE_CONFIG: VoiceConfig = {
  ttsEnabled: false,
  speechRate: 1.0,
  speechPitch: 1.0,
};

const DEFAULT_VOICES: VoiceOption[] = [
  { id: "Zephyr", display_name: "Zephyr", gender: "female" },
  { id: "Puck", display_name: "Puck", gender: "male" },
  { id: "Kore", display_name: "Kore", gender: "female" },
  { id: "Charon", display_name: "Charon", gender: "male" },
  { id: "Fenrir", display_name: "Fenrir", gender: "male" },
];

function nowTime() {
  return new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function App() {
  const keyboardInset = useKeyboardInset();
  const [micOn, setMicOn] = useState(false);
  const [liveStatus, setLiveStatus] = useState<LiveStatus>("idle");
  const [audioLevel, setAudioLevel] = useState(0);
  const [openSheet, setOpenSheet] = useState<HudSheetType>(null);
  const [sheetSubTab, setSheetSubTab] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [serverConfigured, setServerConfigured] = useState<boolean | null>(null);

  const [voices, setVoices] = useState<VoiceOption[]>(DEFAULT_VOICES);
  const [selectedVoice, setSelectedVoice] = useState<string>(() => {
    return localStorage.getItem("jarvis_voice") || "Zephyr";
  });

  // Connected JARVIS repo core state
  const [personality, setPersonality] = useState<PersonalityProfile>(DEFAULT_PERSONALITY);
  const [connector, setConnector] = useState<ConnectorConfig>(DEFAULT_CONNECTOR);
  const [voiceConfig, setVoiceConfig] = useState<VoiceConfig>(DEFAULT_VOICE_CONFIG);
  const [emotion, setEmotion] = useState<EmotionMood>("NEUTRAL");
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [skills, setSkills] = useState<CustomSkill[]>([]);
  const [mcpServers, setMcpServers] = useState<McpServerItem[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationStatusItem[]>([]);
  const [owner, setOwner] = useState<OwnerInfo | null>(null);

  const [messages, setMessages] = useState<TranscriptMessage[]>([]);
  const [commandInput, setCommandInput] = useState("");
  const [attachedImage, setAttachedImage] = useState<AttachedImage | null>(null);
  const [desktopChatInput, setDesktopChatInput] = useState("");
  const [sendingText, setSendingText] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastTopicRef = useRef<string>("");

  const wsRef = useRef<WebSocket | null>(null);
  const wsReadyRef = useRef<boolean>(false);
  const speechFallbackRef = useRef<boolean>(false);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const micOnRef = useRef<boolean>(false);
  const toastTimerRef = useRef<number | null>(null);
  const assistantTranscriptBufferRef = useRef<string>("");
  const userTranscriptBufferRef = useRef<string>("");

  const notify = useCallback((text: string) => {
    setToast(text);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3000);
  }, []);

  const openSheetWithTab = useCallback((sheet: HudSheetType, subTab?: string) => {
    setSheetSubTab(subTab || null);
    setOpenSheet(sheet);
  }, []);

  const appendMessage = useCallback(
    (
      role: TranscriptMessage["role"],
      text: string,
      mode: "voice" | "text",
      imageUrl?: string,
      action?: HudAction
    ) => {
      const trimmed = text.trim();
      if (!trimmed && !imageUrl) return;
      if (role === "user" && trimmed) {
        lastTopicRef.current = trimmed;
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          role,
          text: trimmed || "Attached image",
          imageUrl,
          action,
          timestamp: nowTime(),
          mode,
        },
      ]);
    },
    []
  );

  const refreshJarvisState = useCallback(async () => {
    try {
      const healthRes = await fetch(apiUrl("/api/health"));
      const healthData = await healthRes.json();
      setServerConfigured(Boolean(healthData.configured));
    } catch {
      setServerConfigured(false);
    }

    fetch(apiUrl("/api/voices"))
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.voices) && data.voices.length > 0) {
          setVoices(data.voices);
        }
      })
      .catch(() => {});

    fetch(apiUrl("/api/jarvis/integrations"))
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.integrations)) {
          setIntegrations(data.integrations);
        }
      })
      .catch(() => {});

    try {
      const stateRes = await fetch(apiUrl("/api/jarvis/state"));
      const data = await stateRes.json();
      if (typeof data.serverConfigured === "boolean") {
        setServerConfigured(data.serverConfigured);
      }
      if (data.personality) setPersonality(data.personality);
      if (data.connector) setConnector(data.connector);
      if (data.voiceConfig) setVoiceConfig(data.voiceConfig);
      if (data.emotion) setEmotion(data.emotion);
      if (Array.isArray(data.memories)) setMemories(data.memories);
      if (Array.isArray(data.skills)) setSkills(data.skills);
      if (Array.isArray(data.mcpServers)) setMcpServers(data.mcpServers);
      if (data.owner) setOwner(data.owner);
      if (Array.isArray(data.chatHistory)) {
        setMessages(data.chatHistory);
      }
      if (typeof data.greeting === "string" && data.greeting.trim()) {
        appendMessage("assistant", data.greeting, "text");
      }
    } catch {
      // Ignore transient hydration failures
    }
  }, [appendMessage]);

  // Hydrate JARVIS core state, voices, and session reunion greeting
  useEffect(() => {
    refreshJarvisState();

    const handleVisibilityOrUnload = () => {
      if (document.visibilityState === "hidden") {
        navigator.sendBeacon?.(
          apiUrl("/api/jarvis/exit"),
          new Blob([JSON.stringify({ topic: lastTopicRef.current })], {
            type: "application/json",
          })
        );
      }
    };
    window.addEventListener("visibilitychange", handleVisibilityOrUnload);
    window.addEventListener("beforeunload", handleVisibilityOrUnload);
    return () => {
      window.removeEventListener("visibilitychange", handleVisibilityOrUnload);
      window.removeEventListener("beforeunload", handleVisibilityOrUnload);
    };
  }, [refreshJarvisState]);

  const stopBrowserTts = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const speakBrowserTts = useCallback(
    (text: string, overrideCfg?: VoiceConfig, onDone?: () => void) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        onDone?.();
        return;
      }
      const clean = text.trim();
      if (!clean) {
        onDone?.();
        return;
      }
      const cfg = overrideCfg || voiceConfig;
      window.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.rate = cfg.speechRate;
      utterance.pitch = cfg.speechPitch;
      if (/[\u0980-\u09FF]/.test(clean)) {
        utterance.lang = "bn-BD";
      } else if (/[\u0900-\u097F]/.test(clean)) {
        utterance.lang = "hi-IN";
      } else {
        utterance.lang = "en-US";
      }
      utterance.onstart = () => {
        setLiveStatus("speaking");
        setAudioLevel(0.35);
      };
      const finish = () => {
        setAudioLevel(0);
        if (!micOnRef.current) {
          setLiveStatus("idle");
        }
        onDone?.();
      };
      utterance.onend = finish;
      utterance.onerror = finish;
      window.speechSynthesis.speak(utterance);
    },
    [voiceConfig]
  );

  const stopAllPlayback = useCallback(() => {
    stopBrowserTts();
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    });
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
  }, [stopBrowserTts]);

  const cleanupWsAndAudio = useCallback(() => {
    try {
      processorRef.current?.disconnect();
      sourceNodeRef.current?.disconnect();
    } catch {
      // ignore disconnect errors
    }
    processorRef.current = null;
    sourceNodeRef.current = null;

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }

    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    wsReadyRef.current = false;
  }, []);

  const stopLiveSession = useCallback(
    (nextStatus: LiveStatus = "idle") => {
      micOnRef.current = false;
      speechFallbackRef.current = false;
      setMicOn(false);
      setLiveStatus(nextStatus);
      setAudioLevel(0);

      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }

      if (assistantTranscriptBufferRef.current.trim()) {
        appendMessage("assistant", assistantTranscriptBufferRef.current, "voice");
        assistantTranscriptBufferRef.current = "";
      }
      if (userTranscriptBufferRef.current.trim()) {
        appendMessage("user", userTranscriptBufferRef.current, "voice");
        userTranscriptBufferRef.current = "";
      }

      stopAllPlayback();
      cleanupWsAndAudio();
    },
    [appendMessage, cleanupWsAndAudio, stopAllPlayback]
  );

  useEffect(() => {
    return () => {
      stopLiveSession("idle");
    };
  }, [stopLiveSession]);

  const playIncomingPcm24k = useCallback((base64Data: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;

    const { buffer, rms } = decodePcm24kToBuffer(ctx, base64Data);
    setAudioLevel(rms);
    setLiveStatus("speaking");

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const startTime = Math.max(ctx.currentTime + 0.02, nextStartTimeRef.current);
    source.start(startTime);
    nextStartTimeRef.current = startTime + buffer.duration;

    activeSourcesRef.current.add(source);
    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0 && micOnRef.current) {
        setLiveStatus("listening");
      }
    };
  }, []);

  const startMicStreaming = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Microphone access requires HTTPS or a supported browser.");
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        sampleRate: 16000,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    mediaStreamRef.current = stream;

    const inputCtx = new AudioContext({ sampleRate: 16000 });
    inputCtxRef.current = inputCtx;
    await inputCtx.resume();

    const source = inputCtx.createMediaStreamSource(stream);
    sourceNodeRef.current = source;

    const processor = inputCtx.createScriptProcessor(4096, 1, 1);
    processorRef.current = processor;

    const silentGain = inputCtx.createGain();
    silentGain.gain.value = 0;

    processor.onaudioprocess = (event) => {
      if (!micOnRef.current) return;
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;

      const channelData = event.inputBuffer.getChannelData(0);
      const { base64, rms } = floatTo16BitPcmBase64(channelData);
      if (activeSourcesRef.current.size === 0) {
        setAudioLevel(rms);
      }
      ws.send(JSON.stringify({ type: "audio", data: base64 }));
    };

    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(inputCtx.destination);
  }, []);

  const sendChatAndApplyActions = useCallback(
    async (
      cleanText: string,
      image?: AttachedImage | null,
      options?: { mode?: "voice" | "text"; forceSpeak?: boolean; onSpokenDone?: () => void }
    ) => {
      setSendingText(true);
      setLiveStatus("thinking");
      try {
        const data = getGeminiApiKey()
          ? await directGeminiChat({
              message: cleanText,
              image: image ? { data: image.base64, mimeType: image.mimeType } : null,
              personality,
              memories,
              model: connector.geminiModel,
              useSearchGrounding: connector.useSearchGrounding,
            })
          : await (async () => {
              const res = await fetch(apiUrl("/api/chat"), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  message: cleanText,
                  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                  tzOffsetMinutes: new Date().getTimezoneOffset(),
                  image: image ? { data: image.base64, mimeType: image.mimeType } : undefined,
                }),
              });
              const payload = await res.json();
              if (!res.ok) {
                throw new Error(payload.error || "Failed to generate reply.");
              }
              return payload;
            })();
        if (data.emotion) setEmotion(data.emotion);
        if (Array.isArray(data.memories)) setMemories(data.memories);
        const action = data.action as HudAction | undefined;
        const replyText = data.text || "No response.";
        appendMessage("assistant", replyText, options?.mode || "text", undefined, action);

        const launched = executeHudAction(action, {
          onOpenSheet: openSheetWithTab,
          onOpenCamera: () => fileInputRef.current?.click(),
        });

        const shouldSpeak = Boolean(options?.forceSpeak) || voiceConfig.ttsEnabled;
        if (shouldSpeak) {
          speakBrowserTts(replyText, undefined, options?.onSpokenDone);
        } else {
          if (!micOnRef.current) setLiveStatus("idle");
          options?.onSpokenDone?.();
        }

        if (
          !launched &&
          options?.mode !== "voice" &&
          typeof window !== "undefined" &&
          window.innerWidth < 1024
        ) {
          setOpenSheet("session");
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Message failed.";
        appendMessage("system", msg, options?.mode || "text");
        notify(msg);
        if (!micOnRef.current) setLiveStatus("idle");
        options?.onSpokenDone?.();
      } finally {
        setSendingText(false);
      }
    },
    [
      appendMessage,
      connector,
      memories,
      notify,
      openSheetWithTab,
      personality,
      speakBrowserTts,
      voiceConfig.ttsEnabled,
    ]
  );

  const startBrowserVoiceRecognition = useCallback(
    (reasonToast?: string): boolean => {
      if (typeof window === "undefined") return false;
      const win = window as unknown as {
        SpeechRecognition?: new () => BrowserSpeechRecognition;
        webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
      };
      const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (!SpeechRec) return false;

      cleanupWsAndAudio();
      speechFallbackRef.current = true;
      micOnRef.current = true;
      setMicOn(true);
      setLiveStatus("listening");
      if (reasonToast) {
        notify(reasonToast);
      }

      const startCycle = () => {
        if (!micOnRef.current || !speechFallbackRef.current) return;
        try {
          const rec = new SpeechRec();
          rec.continuous = false;
          rec.interimResults = true;
          rec.lang =
            personality.language === "Bengali"
              ? "bn-BD"
              : personality.language === "Hindi"
                ? "hi-IN"
                : personality.language === "Urdu"
                  ? "ur-PK"
                  : navigator.language || "en-US";
          recognitionRef.current = rec;

          rec.onresult = (ev) => {
            let finalTranscript = "";
            for (let i = ev.resultIndex; i < ev.results.length; i++) {
              const res = ev.results[i];
              if (res?.isFinal && res[0]?.transcript) {
                finalTranscript += `${res[0].transcript} `;
              }
            }
            const spoken = finalTranscript.trim();
            if (!spoken) {
              setAudioLevel(0.28);
              return;
            }
            setAudioLevel(0);
            if (isStopCommand(spoken, true)) {
              stopAllPlayback();
              setLiveStatus("listening");
              notify("Stopped playback");
              return;
            }
            try {
              rec.onend = null;
              rec.stop();
            } catch {
              // ignore
            }
            appendMessage("user", spoken, "voice");
            sendChatAndApplyActions(spoken, undefined, {
              mode: "voice",
              forceSpeak: true,
              onSpokenDone: () => {
                if (micOnRef.current && speechFallbackRef.current) {
                  setLiveStatus("listening");
                  window.setTimeout(startCycle, 180);
                }
              },
            });
          };

          rec.onerror = (ev) => {
            if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
              notify("Microphone permission denied.");
              stopLiveSession("error");
              return;
            }
          };

          rec.onend = () => {
            if (micOnRef.current && speechFallbackRef.current && !sendingText) {
              window.setTimeout(startCycle, 220);
            }
          };

          rec.start();
        } catch {
          stopLiveSession("error");
        }
      };

      startCycle();
      return true;
    },
    [
      appendMessage,
      cleanupWsAndAudio,
      notify,
      personality.language,
      sendChatAndApplyActions,
      sendingText,
      stopAllPlayback,
      stopLiveSession,
    ]
  );

  const startLiveSession = useCallback(async () => {
    if (micOnRef.current) return;

    stopBrowserTts();
    speechFallbackRef.current = false;
    wsReadyRef.current = false;
    micOnRef.current = true;
    setMicOn(true);
    setLiveStatus("connecting");
    notify("Connecting to Voice...");

    if (serverConfigured === false) {
      const ok = startBrowserVoiceRecognition("Voice Active (Speech Mode) — Speak Now");
      if (!ok) {
        notify("Configure GEMINI_API_KEY in Secrets or use Command Core.");
        stopLiveSession("error");
      }
      return;
    }

    try {
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      outputCtxRef.current = outputCtx;
      await outputCtx.resume();
      nextStartTimeRef.current = outputCtx.currentTime;

      const ws = new WebSocket(liveWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: "start",
            voiceName: selectedVoice,
          })
        );
      };

      ws.onmessage = async (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === "ready") {
            wsReadyRef.current = true;
            await startMicStreaming();
            setLiveStatus("listening");
            notify("Gemini Live Connected — Speak Now");
          } else if (msg.type === "audio" && typeof msg.data === "string") {
            playIncomingPcm24k(msg.data);
          } else if (msg.type === "interrupted") {
            stopAllPlayback();
            if (assistantTranscriptBufferRef.current.trim()) {
              appendMessage("assistant", assistantTranscriptBufferRef.current, "voice");
              assistantTranscriptBufferRef.current = "";
            }
            if (micOnRef.current) setLiveStatus("listening");
          } else if (msg.type === "inputTranscript" && typeof msg.text === "string") {
            if (assistantTranscriptBufferRef.current.trim()) {
              appendMessage("assistant", assistantTranscriptBufferRef.current, "voice");
              assistantTranscriptBufferRef.current = "";
            }
            if (
              isStopCommand(
                msg.text,
                activeSourcesRef.current.size > 0 || liveStatus === "speaking"
              )
            ) {
              stopAllPlayback();
              if (micOnRef.current) setLiveStatus("listening");
            }
            if (msg.emotion) setEmotion(msg.emotion);
            userTranscriptBufferRef.current += msg.text;
          } else if (msg.type === "outputTranscript" && typeof msg.text === "string") {
            if (userTranscriptBufferRef.current.trim()) {
              appendMessage("user", userTranscriptBufferRef.current, "voice");
              userTranscriptBufferRef.current = "";
            }
            assistantTranscriptBufferRef.current += msg.text;
          } else if (msg.type === "turnComplete") {
            if (userTranscriptBufferRef.current.trim()) {
              appendMessage("user", userTranscriptBufferRef.current, "voice");
              userTranscriptBufferRef.current = "";
            }
            if (assistantTranscriptBufferRef.current.trim()) {
              appendMessage("assistant", assistantTranscriptBufferRef.current, "voice");
              assistantTranscriptBufferRef.current = "";
            }
          } else if (msg.type === "error") {
            const errMsg = msg.message || "Live voice unavailable";
            if (!wsReadyRef.current && startBrowserVoiceRecognition("Voice Active (Speech Mode) — Speak Now")) {
              return;
            }
            notify(errMsg);
            appendMessage("system", errMsg, "voice");
            stopLiveSession("error");
          } else if (msg.type === "closed") {
            if (micOnRef.current && !wsReadyRef.current) {
              if (startBrowserVoiceRecognition("Voice Active (Speech Mode) — Speak Now")) {
                return;
              }
            }
            if (micOnRef.current && !speechFallbackRef.current) {
              stopLiveSession("idle");
            }
          }
        } catch (err: unknown) {
          const errMsg =
            err instanceof Error ? err.message : "Microphone or audio setup failed";
          if (!wsReadyRef.current && startBrowserVoiceRecognition("Voice Active (Speech Mode) — Speak Now")) {
            return;
          }
          notify(errMsg);
          appendMessage("system", errMsg, "voice");
          stopLiveSession("error");
        }
      };

      ws.onerror = () => {
        if (!wsReadyRef.current && startBrowserVoiceRecognition("Voice Active (Speech Mode) — Speak Now")) {
          return;
        }
        notify("WebSocket connection failed");
        stopLiveSession("error");
      };

      ws.onclose = () => {
        if (micOnRef.current && !wsReadyRef.current) {
          if (startBrowserVoiceRecognition("Voice Active (Speech Mode) — Speak Now")) {
            return;
          }
        }
        if (micOnRef.current && !speechFallbackRef.current) {
          stopLiveSession("idle");
        }
      };
    } catch (err: unknown) {
      if (startBrowserVoiceRecognition("Voice Active (Speech Mode) — Speak Now")) {
        return;
      }
      const msg = err instanceof Error ? err.message : "Microphone or connection failed";
      notify(msg);
      appendMessage("system", msg, "voice");
      stopLiveSession("error");
    }
  }, [
    appendMessage,
    liveStatus,
    notify,
    playIncomingPcm24k,
    selectedVoice,
    serverConfigured,
    startBrowserVoiceRecognition,
    startMicStreaming,
    stopAllPlayback,
    stopBrowserTts,
    stopLiveSession,
  ]);

  const handleToggleMic = useCallback(() => {
    if (micOn) {
      stopLiveSession("idle");
      notify("Live Voice Stopped");
    } else {
      startLiveSession();
    }
  }, [micOn, notify, startLiveSession, stopLiveSession]);

  const handleSendTextMessage = useCallback(
    async (text: string, image?: AttachedImage | null) => {
      const cleanText = text.trim();
      if (!cleanText && !image) return;

      if (
        cleanText &&
        !image &&
        isStopCommand(cleanText, liveStatus === "speaking" || sendingText)
      ) {
        stopAllPlayback();
        setLiveStatus(micOnRef.current ? "listening" : "idle");
        notify("Stopped playback");
        return;
      }

      appendMessage(
        "user",
        cleanText || "Analyze this image.",
        "text",
        image?.dataUrl
      );

      if (micOnRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
        if (image) {
          wsRef.current.send(
            JSON.stringify({
              type: "image",
              data: image.base64,
              mimeType: image.mimeType,
              text: cleanText,
            })
          );
          notify("Image sent to live voice session");
        } else {
          wsRef.current.send(JSON.stringify({ type: "text", text: cleanText }));
          notify("Sent to live voice session");
        }
        return;
      }

      await sendChatAndApplyActions(cleanText, image, { mode: "text" });
    },
    [
      appendMessage,
      liveStatus,
      notify,
      sendChatAndApplyActions,
      sendingText,
      stopAllPlayback,
    ]
  );

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      notify("Please select a valid image file");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      notify("Image must be under 8 MB");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = dataUrl.indexOf(",");
      if (commaIdx === -1) return;
      const base64 = dataUrl.slice(commaIdx + 1);
      setAttachedImage({
        dataUrl,
        base64,
        mimeType: file.type,
        name: file.name,
      });
      notify("Image attached");
    };
    reader.readAsDataURL(file);
  };

  const handleSelectVoice = (voiceId: string) => {
    setSelectedVoice(voiceId);
    localStorage.setItem("jarvis_voice", voiceId);
    notify(`Voice set to ${voiceId}`);
  };

  const handleSavePersonality = async (next: PersonalityProfile) => {
    try {
      const res = await fetch(apiUrl("/api/jarvis/personality"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      const data = await res.json();
      if (data.personality) {
        setPersonality(data.personality);
      }
      if (micOnRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "contextUpdate" }));
      }
      notify("Personality & voice settings saved");
    } catch {
      notify("Failed to save personality settings");
    }
  };

  const handleSaveConnector = async (next: ConnectorConfig): Promise<string | null> => {
    try {
      const res = await fetch(apiUrl("/api/jarvis/connector"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      const data = await res.json();
      if (!res.ok) {
        return data.error || "Invalid connector configuration.";
      }
      if (data.connector) {
        setConnector(data.connector);
      }
      notify("Connector settings saved");
      return null;
    } catch {
      return "Failed to save connector settings.";
    }
  };

  const handleSaveVoiceConfig = async (next: VoiceConfig) => {
    try {
      const res = await fetch(apiUrl("/api/jarvis/voice-config"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      const data = await res.json();
      if (data.voiceConfig) {
        setVoiceConfig(data.voiceConfig);
      }
    } catch {
      notify("Failed to save TTS voice settings");
    }
  };

  const handlePreviewVoice = () => {
    const sample =
      personality.language === "Bengali"
        ? "হ্যালো Boss, আমি জার্ভিস। আজ আপনাকে কীভাবে সাহায্য করতে পারি?"
        : personality.language === "Hindi"
          ? "नमस्ते Boss, मैं जार्विस हूँ। आज मैं आपकी क्या मदद कर सकता हूँ?"
          : `Hello ${personality.addressName || "Boss"}, I am JARVIS. Systems are online and ready.`;
    speakBrowserTts(sample, voiceConfig);
  };

  const handleTestConnection = async (): Promise<ConnectionTestResult | null> => {
    try {
      const res = await fetch(apiUrl("/api/jarvis/test-connection"), {
        method: "POST",
      });
      if (!res.ok) return null;
      return (await res.json()) as ConnectionTestResult;
    } catch {
      return null;
    }
  };

  const handleAddMemory = async (text: string) => {
    try {
      const res = await fetch(apiUrl("/api/jarvis/memory"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = await res.json();
      if (Array.isArray(data.memories)) {
        setMemories(data.memories);
        notify("Saved to long-term memory");
      }
    } catch {
      notify("Failed to save memory");
    }
  };

  const handleDeleteMemory = async (id: string) => {
    try {
      const res = await fetch(apiUrl(`/api/jarvis/memory/${encodeURIComponent(id)}`), {
        method: "DELETE",
      });
      const data = await res.json();
      if (Array.isArray(data.memories)) {
        setMemories(data.memories);
        notify("Memory removed");
      }
    } catch {
      notify("Failed to remove memory");
    }
  };

  const handleClearHistory = async () => {
    setMessages([]);
    try {
      await fetch(apiUrl("/api/jarvis/history"), { method: "DELETE" });
    } catch {
      // Ignore offline error
    }
    notify("Session log cleared");
  };

  const handleTestIntegration = async (
    id: string
  ): Promise<{ ok: boolean; text: string }> => {
    try {
      const res = await fetch(apiUrl("/api/jarvis/integrations/test"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const data = await res.json();
      fetch(apiUrl("/api/jarvis/integrations"))
        .then((r) => r.json())
        .then((d) => {
          if (Array.isArray(d.integrations)) setIntegrations(d.integrations);
        })
        .catch(() => {});
      return {
        ok: Boolean(data.ok),
        text: typeof data.text === "string" ? data.text : "Checked integration.",
      };
    } catch {
      return { ok: false, text: "Failed to reach server for integration check." };
    }
  };

  const handleAddSkill = async (payload: {
    name: string;
    trigger: string;
    description: string;
    instructions: string;
    webhookUrl: string;
  }): Promise<string | null> => {
    try {
      const res = await fetch(apiUrl("/api/jarvis/skills"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) return data.error || "Could not add custom skill.";
      if (Array.isArray(data.skills)) setSkills(data.skills);
      notify(`Skill "${payload.name}" added`);
      return null;
    } catch {
      return "Network error adding skill.";
    }
  };

  const handleToggleSkill = async (id: string) => {
    try {
      const res = await fetch(apiUrl(`/api/jarvis/skills/${encodeURIComponent(id)}/toggle`), {
        method: "POST",
      });
      const data = await res.json();
      if (Array.isArray(data.skills)) setSkills(data.skills);
    } catch {
      notify("Failed to toggle skill");
    }
  };

  const handleDeleteSkill = async (id: string) => {
    try {
      const res = await fetch(apiUrl(`/api/jarvis/skills/${encodeURIComponent(id)}`), {
        method: "DELETE",
      });
      const data = await res.json();
      if (Array.isArray(data.skills)) setSkills(data.skills);
      notify("Skill deleted");
    } catch {
      notify("Failed to delete skill");
    }
  };

  const handleAddMcpServer = async (payload: {
    name: string;
    url: string;
  }): Promise<string | null> => {
    try {
      const res = await fetch(apiUrl("/api/jarvis/mcp"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) return data.error || "Could not connect MCP server.";
      if (Array.isArray(data.mcpServers)) setMcpServers(data.mcpServers);
      notify(`MCP "${payload.name}" connected`);
      return null;
    } catch {
      return "Network error connecting MCP server.";
    }
  };

  const handleSyncMcpServer = async (id: string) => {
    try {
      const res = await fetch(apiUrl(`/api/jarvis/mcp/${encodeURIComponent(id)}/sync`), {
        method: "POST",
      });
      const data = await res.json();
      if (Array.isArray(data.mcpServers)) setMcpServers(data.mcpServers);
      notify("MCP tools refreshed");
    } catch {
      notify("Failed to sync MCP server");
    }
  };

  const handleDeleteMcpServer = async (id: string) => {
    try {
      const res = await fetch(apiUrl(`/api/jarvis/mcp/${encodeURIComponent(id)}`), {
        method: "DELETE",
      });
      const data = await res.json();
      if (Array.isArray(data.mcpServers)) setMcpServers(data.mcpServers);
      notify("MCP server removed");
    } catch {
      notify("Failed to remove MCP server");
    }
  };

  const handleRunTerminal = async (
    command: string
  ): Promise<{ ok: boolean; output: string }> => {
    try {
      const res = await fetch(apiUrl("/api/jarvis/terminal"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command }),
      });
      const data = await res.json();
      return {
        ok: Boolean(data.ok),
        output: typeof data.output === "string" ? data.output : data.error || "No output.",
      };
    } catch {
      return { ok: false, output: "Terminal server request failed." };
    }
  };

  const statusDotColor =
    liveStatus === "listening"
      ? "bg-emerald-400"
      : liveStatus === "speaking"
        ? "bg-cyan-300"
        : liveStatus === "thinking"
          ? "bg-amber-300"
          : liveStatus === "connecting"
            ? "bg-amber-400"
            : liveStatus === "error"
              ? "bg-rose-500"
              : "bg-slate-500";

  const statusText =
    liveStatus === "listening"
      ? "LISTENING..."
      : liveStatus === "speaking"
        ? "JARVIS SPEAKING"
        : liveStatus === "thinking"
          ? "THINKING..."
          : liveStatus === "connecting"
            ? "CONNECTING..."
            : liveStatus === "error"
              ? "CONNECTION ERROR"
              : "TAP MIC TO START LIVE";

  const handleTopCommandSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commandInput.trim();
    if ((!trimmed && !attachedImage) || sendingText) return;
    const imgToSend = attachedImage;
    setCommandInput("");
    setAttachedImage(null);
    await handleSendTextMessage(trimmed, imgToSend);
  };

  const handleDesktopChatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = desktopChatInput.trim();
    if (!trimmed || sendingText) return;
    setDesktopChatInput("");
    await handleSendTextMessage(trimmed);
  };

  return (
    <div className="jarvis-grid-bg min-h-[100dvh] text-slate-100 overflow-x-hidden">
      <div className="w-full max-w-[460px] md:max-w-[540px] lg:max-w-[1080px] mx-auto min-h-[100dvh] flex flex-col justify-between px-4 sm:px-6 pt-[max(0.875rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] relative">
        {/* Top Navigation Header: Balanced Hamburger + Centered JARVIS Crest */}
        <header className="shrink-0">
          <div className="flex items-center justify-between py-2">
            <button
              type="button"
              onClick={() => setOpenSheet("menu")}
              aria-label="Navigation Menu"
              className="chamfer-chip bg-cyan-400/50 hover:bg-cyan-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 shrink-0"
            >
              <span className="chamfer-chip-inner h-11 w-11 flex items-center justify-center bg-[#061418] text-white">
                <Menu className="w-5 h-5" />
              </span>
            </button>

            <div className="chamfer-header-badge bg-gradient-to-r from-cyan-400/55 via-cyan-300/90 to-cyan-400/55 p-[1.25px] shadow-[0_0_20px_rgba(34,211,238,0.2)]">
              <div className="chamfer-header-badge bg-[#041317] px-7 sm:px-8 py-2">
                <span className="font-mono text-xs sm:text-sm font-bold tracking-[0.26em] text-white uppercase whitespace-nowrap">
                  JARVIS
                </span>
              </div>
            </div>

            <div className="w-11 shrink-0" aria-hidden="true" />
          </div>
          <div className="mt-1.5 h-[1px] w-full bg-gradient-to-r from-cyan-500/20 via-cyan-300/75 to-cyan-500/20" />
        </header>

        {/* Main Dashboard Content */}
        <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-7 items-stretch lg:items-center py-5 sm:py-6">
          {/* Primary Geometric HUD Column */}
          <div className="lg:col-span-7 flex flex-col justify-between gap-8 sm:gap-10">
            {/* ROW 1: Balanced Navigation Stack (Left) + Hologram & MIC Unit (Right) */}
            <section className="grid grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] gap-3.5 sm:gap-5 items-center">
              {/* Left Column: 3 Uniform Double-Bevel Module Tabs */}
              <div className="flex flex-col justify-center space-y-3.5">
                {/* 1. CONNECTER (Crimson / Magenta Accent) */}
                <button
                  type="button"
                  onClick={() => setOpenSheet("connecter")}
                  className="chamfer-tab w-full bg-gradient-to-r from-rose-400/85 via-rose-500/55 to-rose-400/75 hover:from-rose-300 hover:to-rose-400 shadow-[0_0_20px_rgba(244,63,94,0.2)] transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                >
                  <div className="chamfer-tab-inner min-h-[54px] sm:min-h-[58px] w-full flex items-center justify-between gap-2 px-3 sm:px-3.5 py-2.5 bg-gradient-to-r from-[#4b0a1c] via-[#340815] to-[#21060e]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-rose-950/90 border border-rose-400/55 flex items-center justify-center text-rose-300 shrink-0">
                        <Link2 className="w-4 h-4" />
                      </div>
                      <span className="font-mono text-[11px] sm:text-xs font-semibold tracking-[0.12em] text-white uppercase truncate">
                        CONNECTER
                      </span>
                    </div>
                    <span className="w-2 h-2 rounded-full bg-rose-400 shadow-[0_0_8px_#fb7185] shrink-0" />
                  </div>
                </button>

                {/* 2. SETTINGS (Silver / Slate Accent) */}
                <button
                  type="button"
                  onClick={() => setOpenSheet("settings")}
                  className="chamfer-tab w-full bg-gradient-to-r from-slate-300/75 via-slate-400/40 to-slate-300/65 hover:from-white hover:to-slate-200 shadow-[0_0_16px_rgba(226,232,240,0.12)] transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
                >
                  <div className="chamfer-tab-inner min-h-[54px] sm:min-h-[58px] w-full flex items-center justify-between gap-2 px-3 sm:px-3.5 py-2.5 bg-gradient-to-r from-[#232833] via-[#191e27] to-[#11151c]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-slate-800/90 border border-slate-300/45 flex items-center justify-center text-slate-200 shrink-0">
                        <Settings className="w-4 h-4" />
                      </div>
                      <span className="font-mono text-[11px] sm:text-xs font-semibold tracking-[0.12em] text-white uppercase truncate">
                        SETTINGS
                      </span>
                    </div>
                    <span className="w-2 h-2 rounded-full bg-white shadow-[0_0_8px_#ffffff] shrink-0" />
                  </div>
                </button>

                {/* 3. SESSION (Cyan / Turquoise Accent) */}
                <button
                  type="button"
                  onClick={() => setOpenSheet("session")}
                  className="chamfer-tab w-full bg-gradient-to-r from-cyan-300/85 via-cyan-400/50 to-cyan-300/75 hover:from-cyan-200 hover:to-cyan-300 shadow-[0_0_20px_rgba(34,211,238,0.2)] transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                >
                  <div className="chamfer-tab-inner min-h-[54px] sm:min-h-[58px] w-full flex items-center justify-between gap-2 px-3 sm:px-3.5 py-2.5 bg-gradient-to-r from-[#073a42] via-[#062930] to-[#04191f]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-cyan-950/90 border border-cyan-400/55 flex items-center justify-center text-cyan-300 shrink-0">
                        <MessageSquare className="w-4 h-4" />
                      </div>
                      <span className="font-mono text-[11px] sm:text-xs font-semibold tracking-[0.12em] text-white uppercase truncate">
                        SESSION
                      </span>
                    </div>
                    <span className="w-2 h-2 rounded-full bg-cyan-300 shadow-[0_0_8px_#67e8f9] shrink-0" />
                  </div>
                </button>
              </div>

              {/* Right Column: Octagonal Hologram + Docked Hexagonal MIC ON Button + Status Capsule */}
              <div className="flex flex-col items-center justify-center relative">
                <HoloAvatar liveStatus={liveStatus} audioLevel={audioLevel} />

                {/* Hexagonal Beveled MIC ON / STOP MIC Button visually docked to Hologram */}
                <button
                  type="button"
                  onClick={handleToggleMic}
                  className={`chamfer-cta -mt-4 sm:-mt-5 z-30 w-[94%] max-w-[230px] transition-all duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
                    micOn
                      ? "bg-gradient-to-r from-rose-400 via-rose-500/75 to-rose-400 shadow-[0_0_24px_rgba(244,63,94,0.34)]"
                      : "bg-gradient-to-r from-cyan-300 via-teal-300/80 to-cyan-300 shadow-[0_0_24px_rgba(34,211,238,0.3)]"
                  }`}
                >
                  <span
                    className={`chamfer-cta-inner min-h-[44px] w-full flex items-center justify-center gap-2 px-4 py-2 font-mono text-xs sm:text-[13px] font-bold tracking-[0.14em] uppercase ${
                      micOn
                        ? "bg-[#1a0a10] text-rose-100"
                        : "bg-[#041417] text-white"
                    }`}
                  >
                    {micOn ? (
                      <MicOff className="w-4 h-4 text-rose-300 shrink-0" />
                    ) : (
                      <Mic className="w-4 h-4 text-cyan-300 shrink-0" />
                    )}
                    <span className="whitespace-nowrap">
                      {micOn ? "STOP MIC" : "MIC ON"}
                    </span>
                  </span>
                </button>

                {/* Live Voice Sub-Status Indicator aligned neatly beneath MIC ON */}
                <button
                  type="button"
                  onClick={() => {
                    if (liveStatus === "error") setOpenSheet("session");
                    else if (serverConfigured === false) setOpenSheet("connecter");
                  }}
                  className="mt-3 w-full max-w-[238px] chamfer-chip bg-cyan-400/50 hover:bg-cyan-300/75 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <span className="chamfer-chip-inner min-h-[34px] w-full px-2.5 sm:px-3 py-1 bg-[#031317]/95 font-mono text-[9.5px] sm:text-[10.5px] tracking-[0.07em] text-cyan-200 uppercase flex items-center justify-center gap-1.5">
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusDotColor}`} />
                    <span className="whitespace-nowrap truncate">{statusText}</span>
                  </span>
                </button>
              </div>
            </section>

            {/* ROW 2: Sculpted Double-Bevel Command Core */}
            <section className="w-full relative mt-auto">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-1 left-7 w-16 h-[2px] bg-gradient-to-r from-cyan-300/90 to-transparent z-20"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-1 right-7 w-16 h-[2px] bg-gradient-to-l from-cyan-300/90 to-transparent z-20"
              />

              <div className="chamfer-frame w-full bg-gradient-to-br from-cyan-400/65 via-teal-400/25 to-cyan-400/60 shadow-[0_0_28px_rgba(6,182,212,0.12)]">
                <div className="chamfer-frame-inner w-full bg-[#041115]/95 p-4 sm:p-5 backdrop-blur-md space-y-3.5">
                  <div className="flex items-center justify-between gap-2.5">
                    <h2 className="font-mono text-xs sm:text-[13px] font-bold tracking-[0.18em] text-white uppercase whitespace-nowrap">
                      Command Core
                    </h2>
                    <span
                      aria-hidden="true"
                      className="w-[1px] h-4 bg-cyan-400/25 shrink-0"
                    />
                    <button
                      type="button"
                      onClick={() => setOpenSheet("settings")}
                      className="font-mono text-[11px] sm:text-xs text-cyan-300 hover:text-cyan-200 transition-colors whitespace-nowrap truncate focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400 rounded px-1 -mr-1"
                    >
                      Voice: {selectedVoice} · {personality.language}
                    </button>
                  </div>

                  {/* Attached Image Preview */}
                  {attachedImage && (
                    <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[#030b0e] border border-cyan-500/35">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={attachedImage.dataUrl}
                          alt={attachedImage.name}
                          className="w-10 h-10 rounded-lg object-cover border border-cyan-400/40 shrink-0"
                        />
                        <span className="font-mono text-xs text-cyan-200 truncate">
                          {attachedImage.name}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAttachedImage(null)}
                        aria-label="Remove attached image"
                        className="min-h-[36px] min-w-[36px] rounded-lg bg-slate-800 hover:bg-rose-950/70 text-slate-300 hover:text-rose-200 flex items-center justify-center transition-colors shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* Uniform 48px Command Input Row */}
                  <form onSubmit={handleTopCommandSubmit} className="flex items-stretch gap-2.5">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleImageSelect}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      aria-label="Attach image"
                      title="Attach image"
                      className={`chamfer-chip transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                        attachedImage
                          ? "bg-emerald-400"
                          : "bg-cyan-400/55 hover:bg-cyan-300"
                      }`}
                    >
                      <span
                        className={`chamfer-chip-inner h-12 w-12 flex items-center justify-center ${
                          attachedImage
                            ? "bg-emerald-950 text-emerald-200"
                            : "bg-[#030d10] text-cyan-300 hover:text-cyan-100"
                        }`}
                      >
                        <ImagePlus className="w-4 h-4" />
                      </span>
                    </button>

                    <div className="chamfer-chip flex-1 bg-cyan-400/45 focus-within:bg-cyan-300 transition-colors min-w-0">
                      <input
                        type="text"
                        value={commandInput}
                        onChange={(e) => setCommandInput(e.target.value)}
                        enterKeyHint="send"
                        autoComplete="off"
                        autoCorrect="on"
                        placeholder={
                          attachedImage
                            ? "Add a question about this image..."
                            : "Ask JARVIS, search web, or open apps..."
                        }
                        className="chamfer-chip-inner h-12 w-full px-3.5 sm:px-4 bg-[#030d10] text-base sm:text-sm text-white placeholder:text-slate-400 focus:outline-none"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={sendingText || (!commandInput.trim() && !attachedImage)}
                      aria-label="Send command"
                      className="chamfer-chip bg-cyan-300 hover:bg-cyan-200 disabled:opacity-45 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                    >
                      <span className="chamfer-chip-inner h-12 w-12 sm:w-14 bg-gradient-to-br from-cyan-300 via-teal-300 to-emerald-400 text-slate-950 font-semibold text-xs flex items-center justify-center">
                        {sendingText ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Send className="w-4 h-4" />
                        )}
                      </span>
                    </button>
                  </form>
                </div>
              </div>
            </section>
          </div>

          {/* Desktop Side Console: Framed in matching Double-Bevel CSS Shape */}
          <aside className="hidden lg:block lg:col-span-5">
            <div className="chamfer-frame w-full h-[540px] bg-gradient-to-br from-cyan-400/55 via-teal-400/20 to-cyan-400/50 shadow-[0_0_28px_rgba(6,182,212,0.1)]">
              <div className="chamfer-frame-inner w-full h-full flex flex-col bg-[#041115]/95 p-4 sm:p-5 backdrop-blur-md">
                <div className="flex items-center justify-between pb-3 border-b border-slate-800/90">
                  <h3 className="font-mono text-xs font-bold tracking-[0.16em] text-slate-200 uppercase">
                    Live Console
                  </h3>
                  <span className="font-mono text-[11px] text-cyan-300 tabular-nums">
                    {emotion} · {memories.length} mem
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto py-3 space-y-2.5 pr-1">
                  {messages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center px-5 text-slate-400 text-xs space-y-2.5">
                      <div className="chamfer-chip bg-cyan-400/30">
                        <div className="chamfer-chip-inner px-4 py-2 bg-[#091c20] font-mono text-[11px] text-cyan-200 uppercase tracking-widest">
                          Ready
                        </div>
                      </div>
                      <p className="text-slate-200 font-medium text-sm">
                        Voice, text, memory &amp; vision
                      </p>
                      <p className="leading-relaxed">
                        Tap <span className="text-cyan-300 font-mono">MIC ON</span> for real-time voice streaming, or use the Command Core to chat, attach images, or say &ldquo;remember that...&rdquo;.
                      </p>
                    </div>
                  ) : (
                    messages.map((m) => (
                      <div
                        key={m.id}
                        className={`p-3 rounded-xl border text-xs leading-relaxed ${
                          m.role === "user"
                            ? "bg-cyan-950/40 border-cyan-500/30 text-cyan-50 ml-6"
                            : m.role === "assistant"
                              ? "bg-[#0b1b1e] border-slate-700/80 text-slate-100 mr-6"
                              : "bg-rose-950/30 border-rose-500/30 text-rose-200"
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 mb-1">
                          <span>
                            {m.role === "user"
                              ? "You"
                              : m.role === "assistant"
                                ? "JARVIS"
                                : "Notice"}
                          </span>
                          <span className="tabular-nums">{m.timestamp}</span>
                        </div>
                        {m.imageUrl && (
                          <img
                            src={m.imageUrl}
                            alt="Attached input"
                            className="mb-2 max-h-40 rounded-lg border border-cyan-500/30 object-contain"
                          />
                        )}
                        <p className="whitespace-pre-wrap">{m.text}</p>
                        {m.action && (
                          <div className="mt-2 pt-2 border-t border-slate-800/80">
                            {m.action.type === "open_url" &&
                            isSafeActionHref(resolvePlatformActionHref(m.action) || undefined) ? (
                              <a
                                href={resolvePlatformActionHref(m.action) || "#"}
                                target={
                                  /^https?:/i.test(resolvePlatformActionHref(m.action) || "")
                                    ? "_blank"
                                    : undefined
                                }
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/60 text-cyan-200 hover:bg-cyan-500/30 font-mono text-[11px]"
                              >
                                {m.action.label}
                              </a>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  executeHudAction(m.action, {
                                    onOpenSheet: openSheetWithTab,
                                    onOpenCamera: () => fileInputRef.current?.click(),
                                  })
                                }
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/60 text-cyan-200 hover:bg-cyan-500/30 font-mono text-[11px]"
                              >
                                {m.action.label}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <form
                  onSubmit={handleDesktopChatSubmit}
                  className="flex items-center gap-2 pt-3 border-t border-slate-800/90"
                >
                  <div className="chamfer-chip flex-1 bg-slate-700/80 focus-within:bg-cyan-400/80 transition-colors">
                    <input
                      type="text"
                      value={desktopChatInput}
                      onChange={(e) => setDesktopChatInput(e.target.value)}
                      enterKeyHint="send"
                      autoComplete="off"
                      placeholder={
                        micOn
                          ? "Send text to live voice session..."
                          : "Message JARVIS..."
                      }
                      className="chamfer-chip-inner min-h-[44px] w-full px-3.5 py-2 bg-[#040d10] text-base sm:text-xs text-white placeholder:text-slate-500 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={sendingText || !desktopChatInput.trim()}
                    aria-label="Send message"
                    className="chamfer-chip bg-cyan-300 disabled:opacity-40"
                  >
                    <span className="chamfer-chip-inner min-h-[44px] min-w-[44px] px-3.5 bg-cyan-500 text-slate-950 font-semibold text-xs flex items-center justify-center">
                      <Send className="w-4 h-4" />
                    </span>
                  </button>
                </form>
              </div>
            </div>
          </aside>
        </main>

        {/* Live Status Toast Bar */}
        <div
          aria-live="polite"
          className={`pointer-events-none fixed bottom-4 left-1/2 -translate-x-1/2 z-50 transition-opacity duration-300 ${
            toast ? "opacity-100" : "opacity-0"
          }`}
        >
          <div className="chamfer-cta bg-cyan-400/65 shadow-[0_8px_28px_rgba(0,0,0,0.85)]">
            <div className="chamfer-cta-inner px-5 py-2 bg-[#06181c] text-cyan-200 font-mono text-xs whitespace-nowrap">
              {toast || "JARVIS READY"}
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Modal / Bottom Sheet */}
      <HudSheet
        openSheet={openSheet}
        initialSubTab={sheetSubTab}
        onClose={() => {
          setOpenSheet(null);
          setSheetSubTab(null);
        }}
        onOpenSheet={(sheet, subTab) => openSheetWithTab(sheet, subTab)}
        liveStatus={liveStatus}
        micOn={micOn}
        onToggleMic={handleToggleMic}
        voices={voices}
        selectedVoice={selectedVoice}
        onSelectVoice={handleSelectVoice}
        voiceConfig={voiceConfig}
        onSaveVoiceConfig={handleSaveVoiceConfig}
        onPreviewVoice={handlePreviewVoice}
        personality={personality}
        onSavePersonality={handleSavePersonality}
        connector={connector}
        onSaveConnector={handleSaveConnector}
        onTestConnection={handleTestConnection}
        integrations={integrations}
        onTestIntegration={handleTestIntegration}
        skills={skills}
        onAddSkill={handleAddSkill}
        onToggleSkill={handleToggleSkill}
        onDeleteSkill={handleDeleteSkill}
        mcpServers={mcpServers}
        onAddMcpServer={handleAddMcpServer}
        onSyncMcpServer={handleSyncMcpServer}
        onDeleteMcpServer={handleDeleteMcpServer}
        onRunTerminal={handleRunTerminal}
        onOpenCamera={() => fileInputRef.current?.click()}
        emotion={emotion}
        memories={memories}
        onAddMemory={handleAddMemory}
        onDeleteMemory={handleDeleteMemory}
        owner={owner}
        messages={messages}
        onSendTextMessage={(text) => handleSendTextMessage(text)}
        onClearHistory={handleClearHistory}
        onRefreshState={refreshJarvisState}
        onNotify={notify}
        sendingText={sendingText}
        serverConfigured={serverConfigured}
      />
    </div>
  );
}
