import { useEffect, useRef, useState } from "react";
import {
  Activity,
  Brain,
  CheckCircle2,
  Cloud,
  Code2,
  Download,
  ExternalLink,
  GitBranch,
  Globe,
  Info,
  KeyRound,
  Loader2,
  MessageSquare,
  Mic,
  Play,
  Plug,
  Plus,
  RefreshCw,
  Send,
  Server,
  Settings as SettingsIcon,
  ShieldCheck,
  Sliders,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  Volume2,
  Wifi,
  Wrench,
  X,
} from "lucide-react";
import {
  AiProviderKind,
  ConnectionTestResult,
  ConnectorConfig,
  CustomSkill,
  EmotionMood,
  HudSheetType,
  HumorLevel,
  IntegrationStatusItem,
  LiveStatus,
  McpServerItem,
  MemoryItem,
  OwnerInfo,
  PersonalityProfile,
  ResponseStyle,
  SarcasmLevel,
  TerminalEntry,
  TranscriptMessage,
  VoiceConfig,
  VoiceMode,
  VoiceOption,
} from "../types";
import { HudSelect } from "./HudSelect";
import {
  apiUrl,
  getConfiguredBackendUrl,
  setConfiguredBackendUrl,
} from "../utils/api";
import { getGeminiApiKey, setGeminiApiKey } from "../utils/geminiClient";
import {
  executeHudAction,
  isSafeActionHref,
  resolvePlatformActionHref,
} from "../utils/appLauncher";

interface HudSheetProps {
  openSheet: HudSheetType;
  initialSubTab?: string | null;
  onClose: () => void;
  onOpenSheet: (sheet: HudSheetType, subTab?: string) => void;
  liveStatus: LiveStatus;
  micOn: boolean;
  onToggleMic: () => void;
  voices: VoiceOption[];
  selectedVoice: string;
  onSelectVoice: (voiceId: string) => void;
  voiceConfig: VoiceConfig;
  onSaveVoiceConfig: (next: VoiceConfig) => Promise<void>;
  onPreviewVoice: () => void;
  personality: PersonalityProfile;
  onSavePersonality: (next: PersonalityProfile) => Promise<void>;
  connector: ConnectorConfig;
  onSaveConnector: (next: ConnectorConfig) => Promise<string | null>;
  onTestConnection: () => Promise<ConnectionTestResult | null>;
  integrations: IntegrationStatusItem[];
  onTestIntegration: (id: string) => Promise<{ ok: boolean; text: string }>;
  skills: CustomSkill[];
  onAddSkill: (payload: {
    name: string;
    trigger: string;
    description: string;
    instructions: string;
    webhookUrl: string;
  }) => Promise<string | null>;
  onToggleSkill: (id: string) => Promise<void>;
  onDeleteSkill: (id: string) => Promise<void>;
  mcpServers: McpServerItem[];
  onAddMcpServer: (payload: { name: string; url: string }) => Promise<string | null>;
  onSyncMcpServer: (id: string) => Promise<void>;
  onDeleteMcpServer: (id: string) => Promise<void>;
  onRunTerminal: (command: string) => Promise<{ ok: boolean; output: string }>;
  onOpenCamera: () => void;
  emotion: EmotionMood;
  memories: MemoryItem[];
  onAddMemory: (text: string) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
  owner: OwnerInfo | null;
  messages: TranscriptMessage[];
  onSendTextMessage: (text: string) => Promise<void>;
  onClearHistory: () => void;
  onRefreshState: () => Promise<void>;
  onNotify: (text: string) => void;
  sendingText: boolean;
  serverConfigured: boolean | null;
}

const LANGUAGE_OPTIONS = ["Auto", "Bengali", "Banglish", "English", "Hindi", "Urdu"].map(
  (lang) => ({ value: lang, label: lang })
);
const HUMOR_OPTIONS: Array<{ value: HumorLevel; label: string }> = [
  { value: "OFF", label: "OFF" },
  { value: "LOW", label: "LOW" },
  { value: "MEDIUM", label: "MEDIUM" },
  { value: "HIGH", label: "HIGH" },
];
const SARCASM_OPTIONS: Array<{ value: SarcasmLevel; label: string }> = [
  { value: "OFF", label: "OFF" },
  { value: "LOW", label: "LOW" },
  { value: "MEDIUM", label: "MEDIUM" },
  { value: "HIGH", label: "HIGH" },
];
const STYLE_OPTIONS: Array<{ value: ResponseStyle; label: string }> = [
  { value: "SHORT", label: "SHORT" },
  { value: "BALANCED", label: "BALANCED" },
  { value: "DETAILED", label: "DETAILED" },
];
const VOICE_MODE_OPTIONS: Array<{ value: VoiceMode; label: string }> = [
  { value: "OFF", label: "Standard" },
  { value: "GIRLFRIEND", label: "Girlfriend" },
  { value: "BOYFRIEND", label: "Boyfriend" },
];
const PROVIDER_OPTIONS: Array<{ value: AiProviderKind; label: string }> = [
  { value: "gemini", label: "Gemini (Fast + Custom Fallback)" },
  { value: "custom", label: "Custom HTTPS (+ Gemini Fallback)" },
];
const GEMINI_MODEL_OPTIONS = [
  { value: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen (Fast Chat)" },
  { value: "gemini-3.1-flash-lite", label: "Gemini 3.1 Flash Lite" },
  { value: "gemini-4-neon", label: "Gemini 4 Neon (Pro)" },
];
const TIMEOUT_OPTIONS = [
  { value: 8000, label: "8,000 ms (Fast)" },
  { value: 15000, label: "15,000 ms (Standard)" },
  { value: 25000, label: "25,000 ms (Patient)" },
];
const RETRY_OPTIONS = [
  { value: 0, label: "0 retries" },
  { value: 1, label: "1 retry" },
  { value: 2, label: "2 retries" },
];

const QUICK_TERMINAL_CHIPS = [
  "status",
  "ls",
  "gh repos",
  "vercel projects",
  "cf zones",
  "mcp list",
  "skills list",
  "help",
  "clear",
];

function integrationIcon(id: IntegrationStatusItem["id"]) {
  if (id === "github") return <GitBranch className="w-4 h-4 text-emerald-300" />;
  if (id === "vercel") return <Code2 className="w-4 h-4 text-cyan-300" />;
  if (id === "cloudflare") return <Cloud className="w-4 h-4 text-amber-300" />;
  return <Sparkles className="w-4 h-4 text-rose-300" />;
}

export function HudSheet({
  openSheet,
  initialSubTab,
  onClose,
  onOpenSheet,
  liveStatus,
  micOn,
  onToggleMic,
  voices,
  selectedVoice,
  onSelectVoice,
  voiceConfig,
  onSaveVoiceConfig,
  onPreviewVoice,
  personality,
  onSavePersonality,
  connector,
  onSaveConnector,
  onTestConnection,
  integrations,
  onTestIntegration,
  skills,
  onAddSkill,
  onToggleSkill,
  onDeleteSkill,
  mcpServers,
  onAddMcpServer,
  onSyncMcpServer,
  onDeleteMcpServer,
  onRunTerminal,
  onOpenCamera,
  emotion,
  memories,
  onAddMemory,
  onDeleteMemory,
  owner,
  messages,
  onSendTextMessage,
  onClearHistory,
  onRefreshState,
  onNotify,
  sendingText,
  serverConfigured,
}: HudSheetProps) {
  const [draftPersonality, setDraftPersonality] = useState<PersonalityProfile>(personality);
  const [draftConnector, setDraftConnector] = useState<ConnectorConfig>(connector);
  const [draftVoiceConfig, setDraftVoiceConfig] = useState<VoiceConfig>(voiceConfig);
  const [backendUrlInput, setBackendUrlInput] = useState<string>(() =>
    getConfiguredBackendUrl()
  );
  const [geminiKeyInput, setGeminiKeyInput] = useState<string>(() =>
    getGeminiApiKey()
  );
  const [connectorError, setConnectorError] = useState<string | null>(null);
  const [testingConnection, setTestingConnection] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);

  // Sub-tabs across Connecter, Settings, Session
  const [connectorTab, setConnectorTab] = useState<"gateway" | "integrations" | "skills">(
    "gateway"
  );
  const [settingsTab, setSettingsTab] = useState<"voice" | "personality" | "terminal">(
    "voice"
  );
  const [sessionTab, setSessionTab] = useState<"chat" | "memory">("chat");

  // Integration live check results
  const [testingIntegId, setTestingIntegId] = useState<string | null>(null);
  const [integDetails, setIntegDetails] = useState<
    Record<string, { ok: boolean; text: string }>
  >({});

  // Custom Skill draft form
  const [skillName, setSkillName] = useState("");
  const [skillTrigger, setSkillTrigger] = useState("");
  const [skillDesc, setSkillDesc] = useState("");
  const [skillInstructions, setSkillInstructions] = useState("");
  const [skillWebhook, setSkillWebhook] = useState("");
  const [skillError, setSkillError] = useState<string | null>(null);
  const [savingSkill, setSavingSkill] = useState(false);

  // MCP server draft form
  const [mcpName, setMcpName] = useState("");
  const [mcpUrl, setMcpUrl] = useState("");
  const [mcpError, setMcpError] = useState<string | null>(null);
  const [connectingMcp, setConnectingMcp] = useState(false);

  // Mobile-safe terminal state
  const [terminalCmd, setTerminalCmd] = useState("");
  const [terminalBusy, setTerminalBusy] = useState(false);
  const [terminalEntries, setTerminalEntries] = useState<TerminalEntry[]>([
    {
      id: "boot-1",
      command: "status",
      output: "JARVIS Safe Console Ready. Tap a chip or type `help` to inspect commands.",
      ok: true,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    },
  ]);

  const [chatInput, setChatInput] = useState("");
  const [memoryInput, setMemoryInput] = useState("");
  const [backupBusy, setBackupBusy] = useState(false);

  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const termEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDraftPersonality(personality);
  }, [personality]);

  useEffect(() => {
    setDraftVoiceConfig(voiceConfig);
  }, [voiceConfig]);

  useEffect(() => {
    setDraftConnector(connector);
    setBackendUrlInput(getConfiguredBackendUrl());
    setGeminiKeyInput(getGeminiApiKey());
    setConnectorError(null);
  }, [connector, openSheet]);

  useEffect(() => {
    if (!initialSubTab) return;
    if (
      openSheet === "connecter" &&
      (initialSubTab === "gateway" ||
        initialSubTab === "integrations" ||
        initialSubTab === "skills")
    ) {
      setConnectorTab(initialSubTab);
    } else if (
      openSheet === "settings" &&
      (initialSubTab === "voice" ||
        initialSubTab === "personality" ||
        initialSubTab === "terminal")
    ) {
      setSettingsTab(initialSubTab);
    } else if (
      openSheet === "session" &&
      (initialSubTab === "chat" || initialSubTab === "memory")
    ) {
      setSessionTab(initialSubTab);
    }
  }, [openSheet, initialSubTab]);

  useEffect(() => {
    if (openSheet === "session" && sessionTab === "chat") {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, openSheet, sessionTab]);

  useEffect(() => {
    if (openSheet === "settings" && settingsTab === "terminal") {
      termEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [terminalEntries.length, openSheet, settingsTab]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && openSheet) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [openSheet, onClose]);

  if (!openSheet) return null;

  const sheetTitle =
    openSheet === "menu"
      ? "Command Drawer"
      : openSheet === "connecter"
        ? "Connecter & Hub"
        : openSheet === "settings"
          ? "Engine & Terminal"
          : openSheet === "about"
            ? "Developer Profile"
            : "Session & Memory";

  const configuredIntegrationsCount = integrations.filter((i) => i.configured).length;
  const activeSkillsCount = skills.filter((s) => s.enabled).length;

  const handleChatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed || sendingText) return;
    setChatInput("");
    await onSendTextMessage(trimmed);
  };

  const handleMemorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = memoryInput.trim();
    if (!trimmed) return;
    setMemoryInput("");
    await onAddMemory(trimmed);
  };

  const handleSaveConnectorClick = async () => {
    const trimmedUrl = backendUrlInput.trim();
    if (trimmedUrl && !/^https?:\/\/.+/i.test(trimmedUrl)) {
      setConnectorError("Server URL must start with http:// or https://");
      return;
    }
    const prevUrl = getConfiguredBackendUrl();
    setConfiguredBackendUrl(trimmedUrl);
    setGeminiApiKey(geminiKeyInput);
    if (trimmedUrl !== prevUrl) {
      await onRefreshState();
    }
    const err = await onSaveConnector(draftConnector);
    setConnectorError(err);
  };

  const handleRunTest = async () => {
    setTestingConnection(true);
    setConnectorError(null);
    const trimmedUrl = backendUrlInput.trim();
    if (trimmedUrl && !/^https?:\/\/.+/i.test(trimmedUrl)) {
      setConnectorError("Server URL must start with http:// or https://");
      setTestingConnection(false);
      return;
    }
    setConfiguredBackendUrl(trimmedUrl);
    setGeminiApiKey(geminiKeyInput);
    const err = await onSaveConnector(draftConnector);
    if (err) {
      setConnectorError(err);
      setTestingConnection(false);
      return;
    }
    const result = await onTestConnection();
    setTestResult(result);
    setTestingConnection(false);
  };

  const handleVerifyIntegration = async (id: string) => {
    setTestingIntegId(id);
    const res = await onTestIntegration(id);
    setIntegDetails((prev) => ({ ...prev, [id]: res }));
    setTestingIntegId(null);
  };

  const handleCreateSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    setSkillError(null);
    setSavingSkill(true);
    const err = await onAddSkill({
      name: skillName,
      trigger: skillTrigger,
      description: skillDesc,
      instructions: skillInstructions,
      webhookUrl: skillWebhook,
    });
    setSavingSkill(false);
    if (err) {
      setSkillError(err);
      return;
    }
    setSkillName("");
    setSkillTrigger("");
    setSkillDesc("");
    setSkillInstructions("");
    setSkillWebhook("");
  };

  const handleConnectMcp = async (e: React.FormEvent) => {
    e.preventDefault();
    setMcpError(null);
    setConnectingMcp(true);
    const err = await onAddMcpServer({ name: mcpName, url: mcpUrl });
    setConnectingMcp(false);
    if (err) {
      setMcpError(err);
      return;
    }
    setMcpName("");
    setMcpUrl("");
  };

  const executeTerminalText = async (rawCommand: string) => {
    const clean = rawCommand.trim();
    if (!clean || terminalBusy) return;
    if (clean.toLowerCase() === "clear") {
      setTerminalEntries([]);
      setTerminalCmd("");
      return;
    }
    setTerminalCmd("");
    setTerminalBusy(true);
    const result = await onRunTerminal(clean);
    setTerminalEntries((prev) => [
      ...prev.slice(-30),
      {
        id: `term-${Date.now()}`,
        command: clean,
        output: result.output,
        ok: result.ok,
        timestamp: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
      },
    ]);
    setTerminalBusy(false);
  };

  const handleDownloadBackup = async () => {
    setBackupBusy(true);
    try {
      const res = await fetch(apiUrl("/api/jarvis/backup"));
      if (!res.ok) throw new Error("Backup failed");
      const snapshot = await res.json();
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `jarvis-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify("JARVIS backup downloaded");
    } catch {
      onNotify("Failed to export backup");
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBackupBusy(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await fetch(apiUrl("/api/jarvis/restore"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Invalid backup file");
      }
      await onRefreshState();
      onNotify("Backup restored successfully");
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : "Failed to restore backup");
    } finally {
      setBackupBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={sheetTitle}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="chamfer-frame w-full max-w-[540px] max-h-[90dvh] bg-gradient-to-br from-cyan-400/65 via-teal-400/25 to-cyan-500/60 shadow-[0_24px_70px_rgba(0,0,0,0.95)]">
        <div className="chamfer-frame-inner w-full max-h-[calc(90dvh-2px)] flex flex-col bg-[#051216] p-4 sm:p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {/* Sheet Header */}
          <div className="flex items-center justify-between pb-3 border-b border-cyan-500/20 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-2 h-2 rounded-full bg-cyan-300 shadow-[0_0_8px_#67e8f9] shrink-0" />
              <h4 className="font-mono text-xs sm:text-sm font-bold tracking-[0.18em] text-white uppercase truncate">
                {sheetTitle}
              </h4>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close panel"
              className="chamfer-chip bg-slate-600/65 hover:bg-cyan-400/80 transition-colors shrink-0"
            >
              <span className="chamfer-chip-inner min-h-[38px] min-w-[44px] px-3 bg-[#09191e] text-slate-200 hover:text-white text-xs font-mono flex items-center justify-center gap-1.5">
                <X className="w-4 h-4" />
                <span>Close</span>
              </span>
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="mt-3.5 space-y-4 text-sm text-slate-200 overflow-y-auto pr-0.5">
            {/* ============================================================== */}
            {/* 1. PREMIUM NAVIGATION DRAWER                                    */}
            {/* ============================================================== */}
            {openSheet === "menu" && (
              <div className="space-y-4">
                {/* Live Telemetry Overview Cards */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="p-2.5 rounded-xl bg-[#091a1f] border border-cyan-500/25">
                    <div className="font-mono text-[10px] text-slate-400 uppercase">
                      AI Core
                    </div>
                    <div
                      className={`mt-0.5 font-mono text-xs font-semibold truncate ${
                        serverConfigured ? "text-emerald-300" : "text-amber-300"
                      }`}
                    >
                      {serverConfigured ? "Online" : "Setup Key"}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#091a1f] border border-cyan-500/25">
                    <div className="font-mono text-[10px] text-slate-400 uppercase">
                      Services
                    </div>
                    <div className="mt-0.5 font-mono text-xs font-semibold text-cyan-200 tabular-nums">
                      {configuredIntegrationsCount}/{integrations.length || 4} Ready
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#091a1f] border border-cyan-500/25">
                    <div className="font-mono text-[10px] text-slate-400 uppercase">
                      Skills &amp; MCP
                    </div>
                    <div className="mt-0.5 font-mono text-xs font-semibold text-emerald-200 tabular-nums">
                      {activeSkillsCount} · {mcpServers.length}
                    </div>
                  </div>
                </div>

                {/* Primary Live Voice Hero Action */}
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onToggleMic();
                  }}
                  className={`chamfer-tab w-full transition-colors text-left ${
                    micOn
                      ? "bg-rose-400/75 hover:bg-rose-300"
                      : "bg-cyan-400/75 hover:bg-cyan-300"
                  }`}
                >
                  <div className="chamfer-tab-inner min-h-[54px] w-full flex items-center justify-between px-4 py-3 bg-gradient-to-r from-[#07262d] to-[#041419]">
                    <div className="flex items-center gap-3">
                      <span className="w-9 h-9 rounded-lg bg-cyan-950/90 border border-cyan-400/45 flex items-center justify-center">
                        <Mic className="w-4 h-4 text-cyan-300" />
                      </span>
                      <div>
                        <div className="font-semibold text-sm text-white">
                          {micOn ? "Stop Voice Mode" : "Start Live Voice"}
                        </div>
                        <div className="text-[11px] text-cyan-200/80">
                          Auto-switches between Gemini Live &amp; Speech Voice
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-[11px] text-cyan-300 uppercase">
                      {liveStatus}
                    </span>
                  </div>
                </button>

                {/* 2-Column Tactile Quick Hub Tiles */}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onOpenSheet("session", "chat")}
                    className="p-3.5 rounded-xl bg-[#091a1f] border border-cyan-500/30 hover:border-cyan-300 text-left transition-colors"
                  >
                    <MessageSquare className="w-5 h-5 text-cyan-300 mb-2" />
                    <div className="text-xs font-semibold text-white">Session &amp; Chat</div>
                    <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                      {messages.length} msgs · {memories.length} mem
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenSheet("settings", "terminal")}
                    className="p-3.5 rounded-xl bg-[#091a1f] border border-emerald-500/30 hover:border-emerald-300 text-left transition-colors"
                  >
                    <Terminal className="w-5 h-5 text-emerald-300 mb-2" />
                    <div className="text-xs font-semibold text-white">Phone Terminal</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Safe CLI · GitHub · Status
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenSheet("connecter", "integrations")}
                    className="p-3.5 rounded-xl bg-[#091a1f] border border-rose-500/30 hover:border-rose-300 text-left transition-colors"
                  >
                    <KeyRound className="w-5 h-5 text-rose-300 mb-2" />
                    <div className="text-xs font-semibold text-white">API &amp; Tokens</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Gemini, GitHub, Vercel, CF
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenSheet("connecter", "skills")}
                    className="p-3.5 rounded-xl bg-[#091a1f] border border-amber-500/30 hover:border-amber-300 text-left transition-colors"
                  >
                    <Plug className="w-5 h-5 text-amber-300 mb-2" />
                    <div className="text-xs font-semibold text-white">Skills &amp; MCP</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {activeSkillsCount} skills · {mcpServers.length} MCP
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenSheet("connecter", "gateway")}
                    className="p-3.5 rounded-xl bg-[#091a1f] border border-slate-700 hover:border-cyan-400/60 text-left transition-colors"
                  >
                    <Activity className="w-5 h-5 text-cyan-200 mb-2" />
                    <div className="text-xs font-semibold text-white">AI Gateway</div>
                    <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                      {connector.geminiModel}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenSheet("settings", "voice")}
                    className="p-3.5 rounded-xl bg-[#091a1f] border border-slate-700 hover:border-slate-400 text-left transition-colors"
                  >
                    <SettingsIcon className="w-5 h-5 text-slate-200 mb-2" />
                    <div className="text-xs font-semibold text-white">Voice &amp; Persona</div>
                    <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                      {selectedVoice} · {personality.language}
                    </div>
                  </button>
                </div>

                {/* Developer Info Card */}
                <button
                  type="button"
                  onClick={() => onOpenSheet("about")}
                  className="w-full p-3 rounded-xl bg-[#08171c] border border-slate-800 hover:border-emerald-400/50 flex items-center justify-between text-left transition-colors"
                >
                  <span className="flex items-center gap-2.5 text-xs font-medium text-slate-200">
                    <Info className="w-4 h-4 text-emerald-300" />
                    <span>About JARVIS &amp; {owner?.creatorName || "Developer"}</span>
                  </span>
                  <span className="font-mono text-[11px] text-emerald-300">Profile</span>
                </button>
              </div>
            )}

            {/* ============================================================== */}
            {/* 2. CONNECTER HUB (Gateway | Integrations | Skills & MCP)        */}
            {/* ============================================================== */}
            {openSheet === "connecter" && (
              <div className="space-y-4">
                {/* Segmented Filter Tabs */}
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#030b0e] border border-slate-800">
                  {(
                    [
                      { id: "gateway", label: "Gateway" },
                      { id: "integrations", label: "Tokens & Cloud" },
                      { id: "skills", label: "Skills & MCP" },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setConnectorTab(tab.id)}
                      className={`min-h-[38px] px-2 rounded-lg font-mono text-[11px] font-semibold transition-colors ${
                        connectorTab === tab.id
                          ? "bg-rose-500/20 text-rose-200 border border-rose-400/50"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {connectorTab === "gateway" && (
                  <div className="space-y-3.5">
                    <div className="p-3.5 rounded-xl bg-gradient-to-r from-[#240a14] to-[#0b1b1e] border border-rose-500/35 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs uppercase tracking-wider text-rose-300">
                          Voice &amp; Chat Routing
                        </span>
                        <span
                          className={`font-mono text-[11px] px-2 py-0.5 rounded-md border ${
                            serverConfigured
                              ? "bg-emerald-950/60 border-emerald-400/50 text-emerald-200"
                              : "bg-amber-950/60 border-amber-400/50 text-amber-200"
                          }`}
                        >
                          {serverConfigured || geminiKeyInput.trim() ? "Gemini Ready" : "Needs Secret Key"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300/80 leading-relaxed">
                        Choose your primary model, failover endpoint, and mobile APK backend server below.
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#091a1f] border border-slate-700/70 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <HudSelect
                          id="jarvis-provider"
                          label="Primary Provider"
                          value={draftConnector.primaryProvider}
                          options={PROVIDER_OPTIONS}
                          onChange={(val) =>
                            setDraftConnector((prev) => ({ ...prev, primaryProvider: val }))
                          }
                          compact
                        />
                        <HudSelect
                          id="jarvis-model"
                          label="Fast Chat Model"
                          value={draftConnector.geminiModel}
                          options={GEMINI_MODEL_OPTIONS}
                          onChange={(val) =>
                            setDraftConnector((prev) => ({ ...prev, geminiModel: val }))
                          }
                          compact
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <HudSelect
                          id="jarvis-timeout"
                          label="Timeout"
                          value={draftConnector.timeoutMs}
                          options={TIMEOUT_OPTIONS}
                          onChange={(val) =>
                            setDraftConnector((prev) => ({
                              ...prev,
                              timeoutMs: Number(val),
                            }))
                          }
                          compact
                        />
                        <HudSelect
                          id="jarvis-retries"
                          label="Retries"
                          value={draftConnector.retryCount}
                          options={RETRY_OPTIONS}
                          onChange={(val) =>
                            setDraftConnector((prev) => ({
                              ...prev,
                              retryCount: Number(val),
                            }))
                          }
                          compact
                        />
                      </div>

                      <div className="pt-1 border-t border-slate-800/80 space-y-1.5">
                        <label
                          htmlFor="apk-backend-url"
                          className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-slate-300"
                        >
                          <Server className="w-3.5 h-3.5 text-cyan-300" />
                          <span>Server URL (For Mobile APK)</span>
                        </label>
                        <input
                          id="apk-backend-url"
                          type="url"
                          value={backendUrlInput}
                          onChange={(e) => setBackendUrlInput(e.target.value)}
                          placeholder="Leave empty on web, or https://your-jarvis-server"
                          className="min-h-[42px] w-full px-3 py-2 rounded-xl bg-[#040d10] border border-slate-700 text-base sm:text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                        />
                      </div>

                      <div className="pt-3 border-t border-slate-800/80 space-y-1.5">
                        <label
                          htmlFor="gemini-api-key"
                          className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-slate-300"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
                          <span>Gemini API Key</span>
                        </label>
                        <input
                          id="gemini-api-key"
                          type="password"
                          value={geminiKeyInput}
                          onChange={(e) => setGeminiKeyInput(e.target.value)}
                          placeholder="AIza... (saved on this device)"
                          className="min-h-[42px] w-full px-3 py-2 rounded-xl bg-[#040d10] border border-slate-700 text-base sm:text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                        />
                        <p className="text-[11px] text-slate-400">
                          With a key saved, JARVIS answers straight from Gemini on this device - no server needed.
                        </p>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#091a1f] border border-slate-700/70 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs font-medium text-white">
                          <Globe className="w-4 h-4 text-cyan-300 shrink-0" />
                          <span>Web Search Grounding</span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Ground answers with live web results.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftConnector((prev) => ({
                            ...prev,
                            useSearchGrounding: !prev.useSearchGrounding,
                          }))
                        }
                        className={`min-h-[38px] px-3.5 rounded-xl font-mono text-xs font-semibold transition-colors shrink-0 ${
                          draftConnector.useSearchGrounding
                            ? "bg-cyan-500/20 border border-cyan-400 text-cyan-200"
                            : "bg-slate-800 border border-slate-600 text-slate-300"
                        }`}
                      >
                        {draftConnector.useSearchGrounding ? "ON" : "OFF"}
                      </button>
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#091a1f] border border-slate-700/70 space-y-2.5">
                      <label
                        htmlFor="custom-endpoint"
                        className="block font-mono text-[11px] uppercase tracking-wider text-slate-300"
                      >
                        Custom HTTPS Failover Endpoint
                      </label>
                      <input
                        id="custom-endpoint"
                        type="url"
                        value={draftConnector.customEndpoint}
                        onChange={(e) =>
                          setDraftConnector((prev) => ({
                            ...prev,
                            customEndpoint: e.target.value,
                          }))
                        }
                        placeholder="https://example.com/api/chat?prompt={prompt}"
                        className="min-h-[42px] w-full px-3 py-2 rounded-xl bg-[#040d10] border border-slate-700 text-base sm:text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                      />
                      <input
                        type="text"
                        value={draftConnector.customModel}
                        onChange={(e) =>
                          setDraftConnector((prev) => ({
                            ...prev,
                            customModel: e.target.value,
                          }))
                        }
                        placeholder="Optional OpenAI-compatible model name"
                        className="min-h-[42px] w-full px-3 py-2 rounded-xl bg-[#040d10] border border-slate-700 text-base sm:text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                      />
                      {connectorError && (
                        <p className="text-xs text-rose-300">{connectorError}</p>
                      )}

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={handleSaveConnectorClick}
                          className="chamfer-chip w-full bg-cyan-400/80 hover:bg-cyan-300 transition-colors"
                        >
                          <span className="chamfer-chip-inner min-h-[42px] w-full flex items-center justify-center bg-[#07262d] text-cyan-100 font-mono text-xs font-semibold">
                            Save Config
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={testingConnection}
                          onClick={handleRunTest}
                          className="chamfer-chip w-full bg-emerald-400/80 hover:bg-emerald-300 disabled:opacity-50 transition-colors"
                        >
                          <span className="chamfer-chip-inner min-h-[42px] w-full flex items-center justify-center gap-1.5 bg-[#062922] text-emerald-100 font-mono text-xs font-semibold">
                            {testingConnection ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Wifi className="w-3.5 h-3.5" />
                            )}
                            <span>Test API</span>
                          </span>
                        </button>
                      </div>

                      {testResult && (
                        <div className="p-2.5 rounded-lg bg-[#040d10] border border-slate-800 space-y-1 text-[11px] font-mono">
                          <div className="flex items-center justify-between">
                            <span className="text-slate-400">
                              Gemini ({testResult.gemini.model}):
                            </span>
                            <span
                              className={
                                testResult.gemini.ok ? "text-emerald-300" : "text-rose-300"
                              }
                            >
                              {testResult.gemini.ok
                                ? `OK (${testResult.gemini.latencyMs}ms)`
                                : testResult.gemini.status}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-slate-400">Custom Endpoint:</span>
                            <span
                              className={
                                testResult.custom.ok
                                  ? "text-emerald-300"
                                  : testResult.custom.configured
                                    ? "text-rose-300"
                                    : "text-slate-500"
                              }
                            >
                              {testResult.custom.ok
                                ? `OK (${testResult.custom.latencyMs}ms)`
                                : testResult.custom.status}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {connectorTab === "integrations" && (
                  <div className="space-y-3">
                    <div className="p-3.5 rounded-xl bg-[#081d22] border border-cyan-500/35 space-y-1.5">
                      <div className="flex items-center gap-2 font-mono text-xs text-cyan-200 uppercase">
                        <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
                        <span>Secure Credentials Architecture</span>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        Add your own <span className="font-mono text-cyan-200">GEMINI_API_KEY</span>,{" "}
                        <span className="font-mono text-emerald-200">GITHUB_TOKEN</span>,{" "}
                        <span className="font-mono text-cyan-200">VERCEL_TOKEN</span>, or{" "}
                        <span className="font-mono text-amber-200">CLOUDFLARE_API_TOKEN</span> in{" "}
                        <strong>Settings &rarr; Secrets</strong> (or server{" "}
                        <span className="font-mono">.env</span>). Secrets remain server-side only and are never exposed in browser code.
                      </p>
                    </div>

                    <div className="space-y-2.5">
                      {integrations.map((item) => {
                        const result = integDetails[item.id];
                        const isTesting = testingIntegId === item.id;
                        return (
                          <div
                            key={item.id}
                            className="p-3.5 rounded-xl bg-[#091a1f] border border-slate-700/80 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="w-8 h-8 rounded-lg bg-[#040d10] border border-slate-700 flex items-center justify-center shrink-0">
                                  {integrationIcon(item.id)}
                                </span>
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-white truncate">
                                    {item.name}
                                  </div>
                                  <div className="font-mono text-[10px] text-slate-400 truncate">
                                    Secret: {item.envVar}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <span
                                  className={`font-mono text-[10px] px-2 py-0.5 rounded-md border ${
                                    item.configured
                                      ? "bg-emerald-950/60 border-emerald-500/40 text-emerald-300"
                                      : "bg-slate-900 border-slate-700 text-slate-400"
                                  }`}
                                >
                                  {item.configured ? "Configured" : "Not Set"}
                                </span>
                                <button
                                  type="button"
                                  disabled={isTesting}
                                  onClick={() => handleVerifyIntegration(item.id)}
                                  className="min-h-[34px] px-2.5 rounded-lg bg-[#040d10] border border-cyan-500/45 hover:border-cyan-300 text-[11px] font-mono text-cyan-200 flex items-center gap-1 disabled:opacity-50"
                                >
                                  {isTesting ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <RefreshCw className="w-3 h-3" />
                                  )}
                                  <span>Verify</span>
                                </button>
                              </div>
                            </div>

                            {result && (
                              <div
                                className={`p-2.5 rounded-lg bg-[#030b0e] border font-mono text-[11px] whitespace-pre-wrap break-words ${
                                  result.ok
                                    ? "border-emerald-500/35 text-emerald-200"
                                    : "border-amber-500/35 text-amber-200"
                                }`}
                              >
                                {result.text}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {connectorTab === "skills" && (
                  <div className="space-y-4">
                    {/* Custom Skills Creator */}
                    <div className="p-3.5 rounded-xl bg-[#091a1f] border border-cyan-500/35 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 font-mono text-xs text-cyan-200 uppercase">
                          <Wrench className="w-4 h-4 text-cyan-300" />
                          <span>Custom Skills ({skills.length})</span>
                        </div>
                      </div>

                      <form onSubmit={handleCreateSkill} className="space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={skillName}
                            onChange={(e) => setSkillName(e.target.value)}
                            placeholder="Skill name (e.g. Morning Brief)"
                            className="min-h-[42px] px-3 py-2 rounded-xl bg-[#040d10] border border-slate-700 text-base sm:text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                          />
                          <input
                            type="text"
                            value={skillTrigger}
                            onChange={(e) => setSkillTrigger(e.target.value)}
                            placeholder="Trigger (e.g. /brief)"
                            className="min-h-[42px] px-3 py-2 rounded-xl bg-[#040d10] border border-slate-700 text-base sm:text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                          />
                        </div>
                        <input
                          type="text"
                          value={skillDesc}
                          onChange={(e) => setSkillDesc(e.target.value)}
                          placeholder="Short description (optional)"
                          className="min-h-[42px] w-full px-3 py-2 rounded-xl bg-[#040d10] border border-slate-700 text-base sm:text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                        />
                        <textarea
                          rows={2}
                          value={skillInstructions}
                          onChange={(e) => setSkillInstructions(e.target.value)}
                          placeholder="Instructions for JARVIS when this skill activates..."
                          className="w-full px-3 py-2 rounded-xl bg-[#040d10] border border-slate-700 text-base sm:text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                        />
                        <input
                          type="url"
                          value={skillWebhook}
                          onChange={(e) => setSkillWebhook(e.target.value)}
                          placeholder="Optional public HTTPS Webhook URL"
                          className="min-h-[42px] w-full px-3 py-2 rounded-xl bg-[#040d10] border border-slate-700 text-base sm:text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                        />
                        {skillError && (
                          <p className="text-xs text-rose-300">{skillError}</p>
                        )}
                        <button
                          type="submit"
                          disabled={savingSkill || !skillName.trim()}
                          className="chamfer-chip w-full bg-cyan-400/80 hover:bg-cyan-300 disabled:opacity-45"
                        >
                          <span className="chamfer-chip-inner min-h-[40px] w-full flex items-center justify-center gap-1.5 bg-[#07262d] text-cyan-100 font-mono text-xs font-semibold">
                            {savingSkill ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Plus className="w-3.5 h-3.5" />
                            )}
                            <span>Add Custom Skill</span>
                          </span>
                        </button>
                      </form>

                      {skills.length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-slate-800">
                          {skills.map((sk) => (
                            <div
                              key={sk.id}
                              className="p-2.5 rounded-xl bg-[#040d10] border border-slate-800 flex items-start justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs font-semibold text-white">
                                    {sk.name}
                                  </span>
                                  {sk.trigger && (
                                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-cyan-950/70 text-cyan-200 border border-cyan-500/30">
                                      {sk.trigger}
                                    </span>
                                  )}
                                </div>
                                {sk.instructions && (
                                  <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">
                                    {sk.instructions}
                                  </p>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => onToggleSkill(sk.id)}
                                  className={`px-2 py-1 rounded-md font-mono text-[10px] border ${
                                    sk.enabled
                                      ? "bg-emerald-950/60 border-emerald-400/50 text-emerald-200"
                                      : "bg-slate-900 border-slate-700 text-slate-400"
                                  }`}
                                >
                                  {sk.enabled ? "ON" : "OFF"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteSkill(sk.id)}
                                  aria-label="Delete skill"
                                  className="min-h-[30px] min-w-[30px] rounded-md text-slate-400 hover:text-rose-300 flex items-center justify-center"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* MCP Server Connectors */}
                    <div className="p-3.5 rounded-xl bg-[#091a1f] border border-amber-500/35 space-y-3">
                      <div className="flex items-center gap-2 font-mono text-xs text-amber-200 uppercase">
                        <Plug className="w-4 h-4 text-amber-300" />
                        <span>MCP Servers ({mcpServers.length})</span>
                      </div>
                      <form onSubmit={handleConnectMcp} className="space-y-2">
                        <input
                          type="text"
                          value={mcpName}
                          onChange={(e) => setMcpName(e.target.value)}
                          placeholder="Server name (e.g. Docs MCP)"
                          className="min-h-[42px] w-full px-3 py-2 rounded-xl bg-[#040d10] border border-slate-700 text-base sm:text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                        />
                        <input
                          type="url"
                          value={mcpUrl}
                          onChange={(e) => setMcpUrl(e.target.value)}
                          placeholder="https://your-mcp-server.example.com/mcp"
                          className="min-h-[42px] w-full px-3 py-2 rounded-xl bg-[#040d10] border border-slate-700 text-base sm:text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                        />
                        {mcpError && (
                          <p className="text-xs text-rose-300">{mcpError}</p>
                        )}
                        <button
                          type="submit"
                          disabled={connectingMcp || !mcpName.trim() || !mcpUrl.trim()}
                          className="chamfer-chip w-full bg-amber-400/80 hover:bg-amber-300 disabled:opacity-45"
                        >
                          <span className="chamfer-chip-inner min-h-[40px] w-full flex items-center justify-center gap-1.5 bg-[#291d05] text-amber-100 font-mono text-xs font-semibold">
                            {connectingMcp ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Plus className="w-3.5 h-3.5" />
                            )}
                            <span>Connect &amp; Discover MCP Tools</span>
                          </span>
                        </button>
                      </form>

                      {mcpServers.length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-slate-800">
                          {mcpServers.map((srv) => (
                            <div
                              key={srv.id}
                              className="p-2.5 rounded-xl bg-[#040d10] border border-slate-800 space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-white truncate">
                                    {srv.name}
                                  </div>
                                  <div className="font-mono text-[10px] text-slate-400 truncate">
                                    {srv.url}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => onSyncMcpServer(srv.id)}
                                    aria-label="Sync MCP tools"
                                    className="min-h-[30px] min-w-[30px] rounded-md text-cyan-300 hover:bg-cyan-950/60 flex items-center justify-center"
                                  >
                                    <RefreshCw className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteMcpServer(srv.id)}
                                    aria-label="Remove MCP server"
                                    className="min-h-[30px] min-w-[30px] rounded-md text-slate-400 hover:text-rose-300 flex items-center justify-center"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              {srv.lastError ? (
                                <p className="text-[11px] text-amber-300 font-mono">
                                  {srv.lastError}
                                </p>
                              ) : (
                                <div className="flex flex-wrap gap-1">
                                  {srv.tools.length === 0 ? (
                                    <span className="text-[11px] text-slate-500 font-mono">
                                      No tools listed yet
                                    </span>
                                  ) : (
                                    srv.tools.slice(0, 8).map((tool) => (
                                      <span
                                        key={tool.name}
                                        className="font-mono text-[10px] px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/35 text-emerald-200"
                                      >
                                        {tool.name}
                                      </span>
                                    ))
                                  )}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ============================================================== */}
            {/* 3. SETTINGS & SAFE TERMINAL (Voice | Personality | Terminal)    */}
            {/* ============================================================== */}
            {openSheet === "settings" && (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#030b0e] border border-slate-800">
                  {(
                    [
                      { id: "voice", label: "Voice" },
                      { id: "personality", label: "Personality" },
                      { id: "terminal", label: "Terminal & Data" },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSettingsTab(tab.id)}
                      className={`min-h-[38px] px-2 rounded-lg font-mono text-[11px] font-semibold transition-colors ${
                        settingsTab === tab.id
                          ? "bg-cyan-500/20 text-cyan-200 border border-cyan-400/50"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {settingsTab === "voice" && (
                  <div className="space-y-4">
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="font-mono text-xs uppercase tracking-wider text-slate-300 flex items-center gap-2">
                          <Volume2 className="w-4 h-4 text-cyan-300" />
                          <span>Assistant Voice</span>
                        </label>
                        <button
                          type="button"
                          onClick={onPreviewVoice}
                          className="px-2.5 py-1.5 rounded-lg bg-[#091a1f] border border-cyan-500/45 text-[11px] font-mono text-cyan-200 hover:bg-cyan-950/60 flex items-center gap-1"
                        >
                          <Play className="w-3 h-3" />
                          <span>Preview</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {voices.slice(0, 6).map((voice) => {
                          const active = voice.id === selectedVoice;
                          return (
                            <button
                              key={voice.id}
                              type="button"
                              onClick={() => onSelectVoice(voice.id)}
                              className={`chamfer-chip text-left transition-all ${
                                active
                                  ? "bg-cyan-400/90"
                                  : "bg-slate-700/70 hover:bg-slate-500/80"
                              }`}
                            >
                              <div
                                className={`chamfer-chip-inner min-h-[42px] px-3 py-2 ${
                                  active
                                    ? "bg-cyan-950/90 text-white"
                                    : "bg-[#091a1f] text-slate-300"
                                }`}
                              >
                                <div className="font-mono text-xs font-semibold truncate">
                                  {voice.display_name}
                                </div>
                                {voice.gender && (
                                  <div className="text-[11px] text-slate-400 capitalize truncate">
                                    {voice.gender}
                                  </div>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#091a1f] border border-slate-700/70 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-medium text-white">
                            Speak Chat Replies (TTS)
                          </div>
                          <p className="text-[11px] text-slate-400">
                            Reads text replies aloud and syncs hologram speaking state.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftVoiceConfig((v) => ({
                              ...v,
                              ttsEnabled: !v.ttsEnabled,
                            }))
                          }
                          className={`min-h-[36px] px-3 rounded-lg font-mono text-xs border ${
                            draftVoiceConfig.ttsEnabled
                              ? "bg-cyan-500/20 border-cyan-400 text-cyan-200"
                              : "bg-[#040d10] border-slate-700 text-slate-400"
                          }`}
                        >
                          {draftVoiceConfig.ttsEnabled ? "ON" : "OFF"}
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-3 pt-1">
                        <div>
                          <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                            <span>Rate</span>
                            <span className="font-mono">
                              {draftVoiceConfig.speechRate.toFixed(1)}x
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.6}
                            max={1.6}
                            step={0.1}
                            value={draftVoiceConfig.speechRate}
                            onChange={(e) =>
                              setDraftVoiceConfig((v) => ({
                                ...v,
                                speechRate: Number(e.target.value),
                              }))
                            }
                            className="w-full accent-cyan-400"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                            <span>Pitch</span>
                            <span className="font-mono">
                              {draftVoiceConfig.speechPitch.toFixed(1)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.6}
                            max={1.6}
                            step={0.1}
                            value={draftVoiceConfig.speechPitch}
                            onChange={(e) =>
                              setDraftVoiceConfig((v) => ({
                                ...v,
                                speechPitch: Number(e.target.value),
                              }))
                            }
                            className="w-full accent-cyan-400"
                          />
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSaveVoiceConfig(draftVoiceConfig)}
                      className="chamfer-chip w-full bg-cyan-300 hover:bg-cyan-200 transition-colors"
                    >
                      <span className="chamfer-chip-inner min-h-[44px] w-full flex items-center justify-center bg-cyan-500 text-slate-950 font-semibold text-xs">
                        Save Voice Settings
                      </span>
                    </button>
                  </div>
                )}

                {settingsTab === "personality" && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <HudSelect
                        id="jarvis-lang"
                        label="Language"
                        value={draftPersonality.language}
                        options={LANGUAGE_OPTIONS}
                        onChange={(val) =>
                          setDraftPersonality((p) => ({ ...p, language: val }))
                        }
                      />
                      <div>
                        <label
                          htmlFor="jarvis-address"
                          className="block font-mono text-[11px] uppercase tracking-wider text-slate-300 mb-1.5"
                        >
                          Address You As
                        </label>
                        <input
                          id="jarvis-address"
                          type="text"
                          value={draftPersonality.addressName}
                          onChange={(e) =>
                            setDraftPersonality((p) => ({
                              ...p,
                              addressName: e.target.value,
                            }))
                          }
                          placeholder="Boss"
                          className="min-h-[44px] w-full px-3 rounded-xl bg-[#040d10] border border-slate-700 text-base sm:text-xs text-white focus:outline-none focus:border-cyan-400"
                        />
                      </div>
                    </div>

                    <div className="space-y-3 p-3.5 rounded-xl bg-[#091a1f] border border-slate-700/70">
                      <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-cyan-200">
                        <Sliders className="w-4 h-4 text-cyan-300" />
                        <span>Personality Engine</span>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <HudSelect
                          id="jarvis-humor"
                          label="Humor"
                          value={draftPersonality.humor}
                          options={HUMOR_OPTIONS}
                          onChange={(val) =>
                            setDraftPersonality((p) => ({ ...p, humor: val }))
                          }
                          compact
                        />
                        <HudSelect
                          id="jarvis-sarcasm"
                          label="Sarcasm"
                          value={draftPersonality.sarcasm}
                          options={SARCASM_OPTIONS}
                          onChange={(val) =>
                            setDraftPersonality((p) => ({ ...p, sarcasm: val }))
                          }
                          compact
                        />
                        <HudSelect
                          id="jarvis-style"
                          label="Length"
                          value={draftPersonality.style}
                          options={STYLE_OPTIONS}
                          onChange={(val) =>
                            setDraftPersonality((p) => ({ ...p, style: val }))
                          }
                          compact
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 items-end">
                        <HudSelect
                          id="jarvis-voicemode"
                          label="Voice Mode"
                          value={draftPersonality.voiceMode}
                          options={VOICE_MODE_OPTIONS}
                          onChange={(val) =>
                            setDraftPersonality((p) => ({ ...p, voiceMode: val }))
                          }
                          compact
                        />

                        <div className="grid grid-cols-2 sm:col-span-2 gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setDraftPersonality((p) => ({
                                ...p,
                                roasting: !p.roasting,
                              }))
                            }
                            className={`min-h-[40px] px-2.5 rounded-xl border text-xs font-medium transition-colors ${
                              draftPersonality.roasting
                                ? "bg-rose-950/60 border-rose-400/60 text-rose-200"
                                : "bg-[#040d10] border-slate-700 text-slate-400"
                            }`}
                          >
                            Roast: {draftPersonality.roasting ? "ON" : "OFF"}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setDraftPersonality((p) => ({ ...p, emoji: !p.emoji }))
                            }
                            className={`min-h-[40px] px-2.5 rounded-xl border text-xs font-medium transition-colors ${
                              draftPersonality.emoji
                                ? "bg-cyan-950/60 border-cyan-400/60 text-cyan-200"
                                : "bg-[#040d10] border-slate-700 text-slate-400"
                            }`}
                          >
                            Emoji: {draftPersonality.emoji ? "ON" : "OFF"}
                          </button>
                        </div>
                      </div>

                      <div className="pt-1 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label
                            htmlFor="jarvis-custom-prompt"
                            className="text-[11px] text-slate-300 font-medium"
                          >
                            Custom Personality Prompt
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              setDraftPersonality((p) => ({
                                ...p,
                                customPromptEnabled: !p.customPromptEnabled,
                              }))
                            }
                            className={`px-2.5 py-1 rounded-md text-[11px] font-mono border ${
                              draftPersonality.customPromptEnabled
                                ? "bg-cyan-500/20 border-cyan-400 text-cyan-200"
                                : "bg-[#040d10] border-slate-700 text-slate-400"
                            }`}
                          >
                            {draftPersonality.customPromptEnabled ? "Enabled" : "Off"}
                          </button>
                        </div>
                        <textarea
                          id="jarvis-custom-prompt"
                          rows={2}
                          value={draftPersonality.customPrompt}
                          onChange={(e) =>
                            setDraftPersonality((p) => ({
                              ...p,
                              customPrompt: e.target.value,
                            }))
                          }
                          placeholder="Describe JARVIS's custom speaking style..."
                          className="w-full px-3 py-2 rounded-xl bg-[#040d10] border border-slate-700 text-base sm:text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSavePersonality(draftPersonality)}
                      className="chamfer-chip w-full bg-cyan-300 hover:bg-cyan-200 transition-colors"
                    >
                      <span className="chamfer-chip-inner min-h-[44px] w-full flex items-center justify-center bg-cyan-500 text-slate-950 font-semibold text-xs">
                        Save Personality
                      </span>
                    </button>
                  </div>
                )}

                {settingsTab === "terminal" && (
                  <div className="space-y-4">
                    {/* Mobile-Friendly Safe Terminal */}
                    <div className="p-3.5 rounded-xl bg-[#030a0c] border border-emerald-500/35 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 font-mono text-xs text-emerald-300 uppercase">
                          <Terminal className="w-4 h-4" />
                          <span>Safe Mobile Terminal</span>
                        </div>
                        <span className="font-mono text-[10px] text-slate-400">
                          Sandboxed CLI
                        </span>
                      </div>

                      {/* Quick Tap Command Chips */}
                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_TERMINAL_CHIPS.map((chip) => (
                          <button
                            key={chip}
                            type="button"
                            onClick={() => executeTerminalText(chip)}
                            className="px-2.5 py-1 rounded-lg bg-[#091a1f] border border-slate-700 hover:border-cyan-400 font-mono text-[11px] text-cyan-200 transition-colors"
                          >
                            {chip}
                          </button>
                        ))}
                      </div>

                      {/* Output Console */}
                      <div className="h-[200px] overflow-y-auto p-2.5 rounded-xl bg-[#020709] border border-slate-800 space-y-2 font-mono text-[11px]">
                        {terminalEntries.length === 0 ? (
                          <div className="text-slate-500">
                            Console cleared. Tap a command chip or type help.
                          </div>
                        ) : (
                          terminalEntries.map((entry) => (
                            <div key={entry.id} className="space-y-0.5">
                              <div className="text-cyan-300">
                                $ {entry.command}
                                <span className="text-slate-600 ml-2 text-[10px]">
                                  {entry.timestamp}
                                </span>
                              </div>
                              <pre
                                className={`whitespace-pre-wrap break-words leading-relaxed ${
                                  entry.ok ? "text-slate-200" : "text-rose-300"
                                }`}
                              >
                                {entry.output}
                              </pre>
                            </div>
                          ))
                        )}
                        <div ref={termEndRef} />
                      </div>

                      {/* Terminal Command Input */}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          executeTerminalText(terminalCmd);
                        }}
                        className="flex items-center gap-2"
                      >
                        <input
                          type="text"
                          value={terminalCmd}
                          onChange={(e) => setTerminalCmd(e.target.value)}
                          enterKeyHint="send"
                          autoCapitalize="none"
                          autoComplete="off"
                          autoCorrect="off"
                          spellCheck={false}
                          placeholder="Type command (e.g. help, ls, gh repos)..."
                          className="min-h-[42px] flex-1 px-3 py-2 rounded-xl bg-[#071317] border border-slate-700 font-mono text-base sm:text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
                        />
                        <button
                          type="submit"
                          disabled={terminalBusy || !terminalCmd.trim()}
                          aria-label="Run command"
                          className="chamfer-chip bg-emerald-400 disabled:opacity-45 shrink-0"
                        >
                          <span className="chamfer-chip-inner min-h-[42px] px-3.5 bg-emerald-950 text-emerald-100 font-mono text-xs font-semibold flex items-center justify-center">
                            {terminalBusy ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              "Run"
                            )}
                          </span>
                        </button>
                      </form>
                    </div>

                    {/* Backup & Restore + Clear Log */}
                    <div className="p-3.5 rounded-xl bg-[#091a1f] border border-slate-700/70 space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono uppercase tracking-wider text-slate-300">
                          Backup &amp; History
                        </span>
                        <span className="font-mono text-[11px] text-emerald-300 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {serverConfigured ? "Fast Chat Ready" : "Needs Server Key"}
                          </span>
                        </span>
                      </div>
                      <input
                        ref={restoreInputRef}
                        type="file"
                        accept="application/json,.json"
                        onChange={handleRestoreFile}
                        className="hidden"
                      />
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          disabled={backupBusy}
                          onClick={handleDownloadBackup}
                          className="min-h-[40px] px-2.5 rounded-xl bg-[#040d10] border border-slate-700 hover:border-cyan-400/70 text-xs text-slate-200 flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                        >
                          <Download className="w-3.5 h-3.5 text-cyan-300" />
                          <span>Export</span>
                        </button>
                        <button
                          type="button"
                          disabled={backupBusy}
                          onClick={() => restoreInputRef.current?.click()}
                          className="min-h-[40px] px-2.5 rounded-xl bg-[#040d10] border border-slate-700 hover:border-emerald-400/70 text-xs text-slate-200 flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                        >
                          <Upload className="w-3.5 h-3.5 text-emerald-300" />
                          <span>Import</span>
                        </button>
                        <button
                          type="button"
                          onClick={onClearHistory}
                          className="min-h-[40px] px-2.5 rounded-xl bg-[#040d10] border border-slate-700 hover:border-rose-400/70 text-xs text-rose-200 flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5 text-rose-300" />
                          <span>Clear Log</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ============================================================== */}
            {/* 4. SESSION & LONG-TERM MEMORY                                   */}
            {/* ============================================================== */}
            {openSheet === "session" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-[#030b0e] border border-slate-800">
                    <button
                      type="button"
                      onClick={() => setSessionTab("chat")}
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-mono transition-colors ${
                        sessionTab === "chat"
                          ? "bg-cyan-500/20 text-cyan-200 border border-cyan-500/40"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      Chat ({messages.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSessionTab("memory")}
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-mono transition-colors flex items-center gap-1.5 ${
                        sessionTab === "memory"
                          ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      <Brain className="w-3.5 h-3.5" />
                      <span>Memory ({memories.length})</span>
                    </button>
                  </div>

                  <span className="font-mono text-[11px] text-cyan-300">
                    Mood: {emotion}
                  </span>
                </div>

                {sessionTab === "chat" ? (
                  <>
                    <div className="max-h-[44vh] overflow-y-auto space-y-2.5 pr-1">
                      {messages.length === 0 ? (
                        <div className="p-4 rounded-xl bg-[#091a1f] border border-slate-800 text-center text-xs text-slate-400">
                          No conversation entries yet. Tap MIC ON to speak with JARVIS, or send a message below.
                        </div>
                      ) : (
                        messages.map((m) => {
                          const actionHref =
                            m.action?.type === "open_url"
                              ? resolvePlatformActionHref(m.action)
                              : null;
                          return (
                            <div
                              key={m.id}
                              className={`p-3 rounded-xl border text-sm leading-relaxed ${
                                m.role === "user"
                                  ? "bg-cyan-950/40 border-cyan-500/30 text-cyan-50 ml-4"
                                  : m.role === "assistant"
                                    ? "bg-[#091a1f] border-slate-700/80 text-slate-100 mr-4"
                                    : "bg-rose-950/30 border-rose-500/30 text-rose-200 text-xs"
                              }`}
                            >
                              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 mb-1">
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
                                  isSafeActionHref(actionHref || undefined) ? (
                                    <a
                                      href={actionHref || "#"}
                                      target={
                                        /^https?:/i.test(actionHref || "")
                                          ? "_blank"
                                          : undefined
                                      }
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/60 text-cyan-200 hover:bg-cyan-500/30 font-mono text-xs"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                      <span>{m.action.label}</span>
                                    </a>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        executeHudAction(m.action, {
                                          onOpenSheet,
                                          onOpenCamera,
                                        })
                                      }
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/60 text-cyan-200 hover:bg-cyan-500/30 font-mono text-xs"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                      <span>{m.action.label}</span>
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                      <div ref={chatEndRef} />
                    </div>

                    <form
                      onSubmit={handleChatSubmit}
                      className="flex items-center gap-2 pt-2 border-t border-slate-800"
                    >
                      <input
                        type="text"
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        enterKeyHint="send"
                        autoComplete="off"
                        placeholder={
                          micOn
                            ? "Send text into live voice session..."
                            : "Ask JARVIS, search web, or open any app..."
                        }
                        className="min-h-[44px] flex-1 px-3.5 py-2 rounded-xl bg-[#040d10] border border-slate-700 text-base sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                      />
                      <button
                        type="submit"
                        disabled={sendingText || !chatInput.trim()}
                        aria-label="Send message"
                        className="chamfer-chip bg-cyan-300 disabled:opacity-40"
                      >
                        <span className="chamfer-chip-inner min-h-[44px] min-w-[44px] px-4 bg-cyan-500 text-slate-950 font-semibold text-xs flex items-center justify-center">
                          {sendingText ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Send className="w-4 h-4" />
                          )}
                        </span>
                      </button>
                    </form>
                  </>
                ) : (
                  <div className="space-y-3">
                    <form onSubmit={handleMemorySubmit} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={memoryInput}
                        onChange={(e) => setMemoryInput(e.target.value)}
                        enterKeyHint="send"
                        autoComplete="off"
                        placeholder="Teach JARVIS a permanent fact..."
                        className="min-h-[42px] flex-1 px-3 py-2 rounded-xl bg-[#040d10] border border-slate-700 text-base sm:text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
                      />
                      <button
                        type="submit"
                        disabled={!memoryInput.trim()}
                        className="chamfer-chip bg-emerald-400 disabled:opacity-40"
                      >
                        <span className="chamfer-chip-inner min-h-[42px] px-3.5 bg-emerald-950 text-emerald-100 text-xs font-medium flex items-center gap-1">
                          <Plus className="w-3.5 h-3.5" />
                          <span>Save</span>
                        </span>
                      </button>
                    </form>

                    <div className="max-h-[38vh] overflow-y-auto space-y-2 pr-1">
                      {memories.length === 0 ? (
                        <div className="p-4 rounded-xl bg-[#091a1f] border border-slate-800 text-center text-xs text-slate-400">
                          No saved memories yet. Say &ldquo;remember that...&rdquo; or add one above.
                        </div>
                      ) : (
                        memories.map((mem) => (
                          <div
                            key={mem.id}
                            className="p-2.5 rounded-xl bg-[#091a1f] border border-slate-800 flex items-start justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="font-mono text-[10px] text-emerald-300 uppercase">
                                {mem.category} · {mem.createdAt}
                              </div>
                              <p className="text-xs text-slate-200 mt-0.5 break-words">
                                {mem.text}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => onDeleteMemory(mem.id)}
                              aria-label="Delete memory"
                              className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-950/50 flex items-center justify-center shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ============================================================== */}
            {/* 5. DEVELOPER PROFILE                                            */}
            {/* ============================================================== */}
            {openSheet === "about" && (
              <div className="space-y-4">
                <div className="chamfer-frame bg-emerald-400/40">
                  <div className="chamfer-frame-inner p-4 bg-[#091a1f] space-y-2">
                    <div className="font-mono text-xs text-emerald-300 uppercase tracking-wider">
                      {owner?.productName || "JARVIS"} · {owner?.brand || "Arian Ahamed Ayan"}
                    </div>
                    <h5 className="text-base font-bold text-white">
                      {owner?.creatorName || "Arian Ahamed Ayan"}
                    </h5>
                    <p className="text-xs text-slate-300">
                      {owner?.creatorTitle || "Developer & Creator"} ·{" "}
                      {owner?.creatorCountry || "Bangladesh"}
                    </p>
                    <p className="text-xs text-slate-400 leading-relaxed pt-1">
                      {owner?.bio ||
                        "JARVIS is authored and maintained by Arian Ahamed Ayan."}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
