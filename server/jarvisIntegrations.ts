/**
 * JARVIS Integrations, MCP, Custom Skills, App Launcher & Safe Terminal Engine
 * Server-side tokens stay strictly in process.env (GitHub, Vercel, Cloudflare, Gemini).
 * URLs for Custom Skills & MCP servers are restricted to public HTTPS endpoints.
 */
import dns from "node:dns/promises";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKSPACE_ROOT = path.resolve(__dirname, "..");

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
  sheet?: "menu" | "connecter" | "settings" | "session" | "about";
  subTab?: string;
}

function isPrivateHost(hostname: string): boolean {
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
  const ipVer = net.isIP(host);
  if (ipVer === 4) {
    const p = host.split(".").map(Number);
    if (p[0] === 127 || p[0] === 10 || p[0] === 0) return true;
    if (p[0] === 169 && p[1] === 254) return true;
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
    if (p[0] === 192 && p[1] === 168) return true;
    if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true;
  } else if (ipVer === 6) {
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

export function validatePublicHttpsUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "URL is required.";
  if (trimmed.length > 2048) return "URL is too long.";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") {
      return "URL must start with https://";
    }
    if (parsed.username || parsed.password || parsed.hash) {
      return "URL must not include credentials or fragments.";
    }
    if (!parsed.hostname || isPrivateHost(parsed.hostname)) {
      return "Private, loopback, or internal network hosts are not allowed.";
    }
    return null;
  } catch {
    return "Enter a valid HTTPS URL.";
  }
}

/* -------------------------------------------------------------------------- */
/* Server-Side Cloud & Dev Integrations (GitHub, Vercel, Cloudflare, Gemini)  */
/* -------------------------------------------------------------------------- */

export function getIntegrationsStatus(geminiModel: string): IntegrationStatusItem[] {
  return [
    {
      id: "gemini",
      name: "Google Gemini AI",
      configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      envVar: "GEMINI_API_KEY",
      summary: process.env.GEMINI_API_KEY?.trim()
        ? `Ready (${geminiModel})`
        : "Set GEMINI_API_KEY in Settings > Secrets",
    },
    {
      id: "github",
      name: "GitHub",
      configured: Boolean(process.env.GITHUB_TOKEN?.trim()),
      envVar: "GITHUB_TOKEN",
      summary: process.env.GITHUB_TOKEN?.trim()
        ? "Token active — repos & workflow status ready"
        : "Set GITHUB_TOKEN in Settings > Secrets",
    },
    {
      id: "vercel",
      name: "Vercel",
      configured: Boolean(process.env.VERCEL_TOKEN?.trim()),
      envVar: "VERCEL_TOKEN",
      summary: process.env.VERCEL_TOKEN?.trim()
        ? "Token active — projects & deployments ready"
        : "Set VERCEL_TOKEN in Settings > Secrets",
    },
    {
      id: "cloudflare",
      name: "Cloudflare",
      configured: Boolean(process.env.CLOUDFLARE_API_TOKEN?.trim()),
      envVar: "CLOUDFLARE_API_TOKEN",
      summary: process.env.CLOUDFLARE_API_TOKEN?.trim()
        ? "Token active — zones & DNS ready"
        : "Set CLOUDFLARE_API_TOKEN in Settings > Secrets",
    },
  ];
}

export async function queryGitHubSummary(): Promise<{
  ok: boolean;
  text: string;
}> {
  const token = process.env.GITHUB_TOKEN?.trim();
  if (!token) {
    return {
      ok: false,
      text: "GitHub is not connected yet. Add GITHUB_TOKEN in Settings > Secrets to inspect your repositories.",
    };
  }
  try {
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "JARVIS-Assistant/3.0",
    };
    const [userResp, reposResp] = await Promise.all([
      fetch("https://api.github.com/user", {
        headers,
        signal: AbortSignal.timeout(8000),
      }),
      fetch("https://api.github.com/user/repos?sort=updated&per_page=5", {
        headers,
        signal: AbortSignal.timeout(8000),
      }),
    ]);
    if (!userResp.ok) {
      return {
        ok: false,
        text: `GitHub returned HTTP ${userResp.status}. Check GITHUB_TOKEN permissions.`,
      };
    }
    const user = (await userResp.json()) as { login?: string; public_repos?: number };
    const repos = reposResp.ok
      ? ((await reposResp.json()) as Array<{
          full_name: string;
          private: boolean;
          default_branch: string;
        }>)
      : [];
    const repoList = repos.length
      ? repos
          .map(
            (r, i) =>
              `${i + 1}. ${r.full_name} (${r.private ? "private" : "public"} · ${r.default_branch})`
          )
          .join("\n")
      : "No recent repositories found.";
    return {
      ok: true,
      text: `GitHub connected as @${user.login || "user"} (${user.public_repos ?? 0} public repos).\nRecent repos:\n${repoList}`,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      text: err instanceof Error ? err.message : "Failed to reach GitHub API.",
    };
  }
}

export async function queryVercelSummary(): Promise<{
  ok: boolean;
  text: string;
}> {
  const token = process.env.VERCEL_TOKEN?.trim();
  if (!token) {
    return {
      ok: false,
      text: "Vercel is not connected yet. Add VERCEL_TOKEN in Settings > Secrets to inspect projects and deployments.",
    };
  }
  try {
    const headers = {
      Authorization: `Bearer ${token}`,
      "User-Agent": "JARVIS-Assistant/3.0",
    };
    const [userResp, projResp, depResp] = await Promise.all([
      fetch("https://api.vercel.com/v2/user", {
        headers,
        signal: AbortSignal.timeout(8000),
      }),
      fetch("https://api.vercel.com/v9/projects?limit=5", {
        headers,
        signal: AbortSignal.timeout(8000),
      }),
      fetch("https://api.vercel.com/v6/deployments?limit=3", {
        headers,
        signal: AbortSignal.timeout(8000),
      }),
    ]);
    if (!userResp.ok) {
      return {
        ok: false,
        text: `Vercel returned HTTP ${userResp.status}. Check VERCEL_TOKEN.`,
      };
    }
    const userData = (await userResp.json()) as {
      user?: { username?: string; email?: string };
    };
    const projData = projResp.ok
      ? ((await projResp.json()) as {
          projects?: Array<{ name: string; framework?: string | null }>;
        })
      : { projects: [] };
    const depData = depResp.ok
      ? ((await depResp.json()) as {
          deployments?: Array<{ name: string; state?: string; url?: string }>;
        })
      : { deployments: [] };

    const projects = projData.projects ?? [];
    const deps = depData.deployments ?? [];
    const projLines = projects.length
      ? projects
          .map((p, i) => `${i + 1}. ${p.name}${p.framework ? ` (${p.framework})` : ""}`)
          .join("\n")
      : "No Vercel projects found.";
    const depLines = deps.length
      ? deps
          .map((d) => `• ${d.name}: ${d.state || "UNKNOWN"}${d.url ? ` (${d.url})` : ""}`)
          .join("\n")
      : "No recent deployments.";

    return {
      ok: true,
      text: `Vercel connected (${userData.user?.username || "account"}).\nProjects:\n${projLines}\nRecent deployments:\n${depLines}`,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      text: err instanceof Error ? err.message : "Failed to reach Vercel API.",
    };
  }
}

export async function queryCloudflareSummary(): Promise<{
  ok: boolean;
  text: string;
}> {
  const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (!token) {
    return {
      ok: false,
      text: "Cloudflare is not connected yet. Add CLOUDFLARE_API_TOKEN in Settings > Secrets to inspect zones and DNS.",
    };
  }
  try {
    const headers = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    };
    const [verifyResp, zonesResp] = await Promise.all([
      fetch("https://api.cloudflare.com/client/v4/user/tokens/verify", {
        headers,
        signal: AbortSignal.timeout(8000),
      }),
      fetch("https://api.cloudflare.com/client/v4/zones?per_page=5", {
        headers,
        signal: AbortSignal.timeout(8000),
      }),
    ]);
    const verifyData = (await verifyResp.json()) as {
      success?: boolean;
      result?: { status?: string };
      errors?: Array<{ message?: string }>;
    };
    if (!verifyResp.ok || !verifyData.success) {
      return {
        ok: false,
        text:
          verifyData.errors?.[0]?.message ||
          `Cloudflare returned HTTP ${verifyResp.status}.`,
      };
    }
    const zonesData = zonesResp.ok
      ? ((await zonesResp.json()) as {
          result?: Array<{ name: string; status: string; plan?: { name?: string } }>;
        })
      : { result: [] };
    const zones = zonesData.result ?? [];
    const zoneLines = zones.length
      ? zones
          .map(
            (z, i) =>
              `${i + 1}. ${z.name} (${z.status}${z.plan?.name ? ` · ${z.plan.name}` : ""})`
          )
          .join("\n")
      : "No zones accessible for this token.";
    return {
      ok: true,
      text: `Cloudflare token ${verifyData.result?.status || "active"}.\nZones:\n${zoneLines}`,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      text: err instanceof Error ? err.message : "Failed to reach Cloudflare API.",
    };
  }
}

/* -------------------------------------------------------------------------- */
/* MCP (Model Context Protocol) JSON-RPC 2.0 HTTPS Client                     */
/* -------------------------------------------------------------------------- */

async function mcpJsonRpc(
  serverUrl: string,
  method: string,
  params: Record<string, unknown> = {}
): Promise<Record<string, unknown>> {
  const err = validatePublicHttpsUrl(serverUrl);
  if (err) throw new Error(err);

  const resp = await fetch(serverUrl, {
    method: "POST",
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: Date.now(),
      method,
      params,
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!resp.ok) {
    throw new Error(`MCP server returned HTTP ${resp.status}`);
  }

  const text = await resp.text();
  let parsed: Record<string, unknown>;
  if (text.trim().startsWith("data:") || text.includes("\ndata:")) {
    const dataLine = text
      .split("\n")
      .map((l) => l.trim())
      .find((l) => l.startsWith("data:") && l.length > 5);
    if (!dataLine) {
      throw new Error("MCP server returned an empty SSE stream.");
    }
    parsed = JSON.parse(dataLine.slice(5).trim()) as Record<string, unknown>;
  } else {
    parsed = JSON.parse(text) as Record<string, unknown>;
  }

  if (parsed.error && typeof parsed.error === "object") {
    const e = parsed.error as { message?: string };
    throw new Error(e.message || "MCP RPC error");
  }
  return (parsed.result as Record<string, unknown>) || {};
}

export async function discoverMcpTools(serverUrl: string): Promise<McpToolInfo[]> {
  try {
    await mcpJsonRpc(serverUrl, "initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "JARVIS", version: "3.0.0" },
    });
  } catch {
    // Some stateless MCP gateways skip initialize and answer tools/list directly
  }
  const result = await mcpJsonRpc(serverUrl, "tools/list", {});
  const toolsRaw = Array.isArray(result.tools) ? result.tools : [];
  return toolsRaw
    .filter((t): t is { name: string; description?: string } =>
      Boolean(t && typeof t === "object" && typeof (t as { name?: unknown }).name === "string")
    )
    .slice(0, 40)
    .map((t) => ({
      name: t.name,
      description: typeof t.description === "string" ? t.description.slice(0, 180) : undefined,
    }));
}

export async function invokeMcpTool(
  serverUrl: string,
  toolName: string,
  args: Record<string, unknown> = {}
): Promise<string> {
  const result = await mcpJsonRpc(serverUrl, "tools/call", {
    name: toolName,
    arguments: args,
  });
  const content = Array.isArray(result.content) ? result.content : [];
  const textParts = content
    .map((c) => {
      if (c && typeof c === "object" && typeof (c as { text?: unknown }).text === "string") {
        return (c as { text: string }).text;
      }
      return JSON.stringify(c);
    })
    .filter(Boolean);
  if (textParts.length > 0) return textParts.join("\n").slice(0, 2000);
  return JSON.stringify(result).slice(0, 1200);
}

/* -------------------------------------------------------------------------- */
/* Cross-Platform App & HUD Launcher (Android Intents + Web URLs + Sheets)    */
/* -------------------------------------------------------------------------- */

interface AppTargetSpec {
  names: string[];
  label: string;
  url: string;
  searchUrl?: (q: string) => string;
  androidPkg?: string;
}

const APP_CATALOG: AppTargetSpec[] = [
  {
    names: ["youtube", "yt"],
    label: "YouTube",
    url: "https://www.youtube.com/",
    searchUrl: (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
    androidPkg: "com.google.android.youtube",
  },
  {
    names: ["youtube music", "yt music"],
    label: "YouTube Music",
    url: "https://music.youtube.com/",
    searchUrl: (q) => `https://music.youtube.com/search?q=${encodeURIComponent(q)}`,
    androidPkg: "com.google.android.apps.youtube.music",
  },
  {
    names: ["whatsapp", "wa"],
    label: "WhatsApp",
    url: "https://wa.me/",
    androidPkg: "com.whatsapp",
  },
  {
    names: ["telegram", "tg"],
    label: "Telegram",
    url: "https://t.me/",
    androidPkg: "org.telegram.messenger",
  },
  {
    names: ["spotify"],
    label: "Spotify",
    url: "https://open.spotify.com/",
    searchUrl: (q) => `https://open.spotify.com/search/${encodeURIComponent(q)}`,
    androidPkg: "com.spotify.music",
  },
  {
    names: ["instagram", "insta"],
    label: "Instagram",
    url: "https://www.instagram.com/",
    androidPkg: "com.instagram.android",
  },
  {
    names: ["facebook", "fb"],
    label: "Facebook",
    url: "https://www.facebook.com/",
    androidPkg: "com.facebook.katana",
  },
  {
    names: ["messenger"],
    label: "Messenger",
    url: "https://www.messenger.com/",
    androidPkg: "com.facebook.orca",
  },
  {
    names: ["x", "twitter"],
    label: "X (Twitter)",
    url: "https://x.com/",
    androidPkg: "com.twitter.android",
  },
  {
    names: ["discord"],
    label: "Discord",
    url: "https://discord.com/app",
    androidPkg: "com.discord",
  },
  {
    names: ["github", "git hub"],
    label: "GitHub",
    url: "https://github.com/",
    searchUrl: (q) => `https://github.com/search?q=${encodeURIComponent(q)}`,
    androidPkg: "com.github.android",
  },
  {
    names: ["vercel"],
    label: "Vercel Dashboard",
    url: "https://vercel.com/dashboard",
  },
  {
    names: ["cloudflare", "cf"],
    label: "Cloudflare Dashboard",
    url: "https://dash.cloudflare.com/",
  },
  {
    names: ["maps", "google maps", "map", "navigation"],
    label: "Google Maps",
    url: "https://maps.google.com/",
    searchUrl: (q) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`,
    androidPkg: "com.google.android.apps.maps",
  },
  {
    names: ["gmail", "mail", "email"],
    label: "Gmail",
    url: "https://mail.google.com/",
    androidPkg: "com.google.android.gm",
  },
  {
    names: ["drive", "google drive"],
    label: "Google Drive",
    url: "https://drive.google.com/",
    androidPkg: "com.google.android.apps.docs",
  },
  {
    names: ["calendar", "google calendar"],
    label: "Google Calendar",
    url: "https://calendar.google.com/",
    androidPkg: "com.google.android.calendar",
  },
  {
    names: ["translate", "google translate"],
    label: "Google Translate",
    url: "https://translate.google.com/",
    searchUrl: (q) => `https://translate.google.com/?text=${encodeURIComponent(q)}`,
    androidPkg: "com.google.android.apps.translate",
  },
  {
    names: ["google", "chrome", "browser"],
    label: "Google Search",
    url: "https://www.google.com/",
    searchUrl: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`,
    androidPkg: "com.android.chrome",
  },
  {
    names: ["play store", "playstore"],
    label: "Google Play Store",
    url: "https://play.google.com/store",
    searchUrl: (q) => `https://play.google.com/store/search?q=${encodeURIComponent(q)}`,
    androidPkg: "com.android.vending",
  },
  {
    names: ["netflix"],
    label: "Netflix",
    url: "https://www.netflix.com/",
    androidPkg: "com.netflix.mediaclient",
  },
  {
    names: ["tiktok"],
    label: "TikTok",
    url: "https://www.tiktok.com/",
    androidPkg: "com.zhiliaoapp.musically",
  },
  {
    names: ["linkedin"],
    label: "LinkedIn",
    url: "https://www.linkedin.com/",
    androidPkg: "com.linkedin.android",
  },
  {
    names: ["reddit"],
    label: "Reddit",
    url: "https://www.reddit.com/",
    androidPkg: "com.reddit.frontpage",
  },
  {
    names: ["calculator", "calc"],
    label: "Calculator",
    url: "https://www.google.com/search?q=calculator",
    androidPkg: "com.google.android.calculator",
  },
];

export function resolveAppLaunchCommand(
  rawText: string,
  address: string
): { reply: string; action: HudAction } | null {
  const lower = rawText.trim().toLowerCase();

  // Dialer / Phone Call
  const callMatch = lower.match(/^(?:call|dial|phone)\s+([+\d\s-]{4,20})$/i);
  if (callMatch?.[1]) {
    const num = callMatch[1].replace(/\s+/g, "");
    return {
      reply: `${address}, opening phone dialer for ${num}.`,
      action: {
        type: "open_url",
        label: `Call ${num}`,
        url: `tel:${num}`,
      },
    };
  }

  // Internal HUD Sheets (Settings, Connecter, Session, Terminal, Memory, Skills)
  const internalMap: Array<{
    re: RegExp;
    label: string;
    sheet: HudAction["sheet"];
    subTab?: string;
  }> = [
    { re: /^(?:open|show|go to)\s+(?:the\s+)?(?:terminal|console|shell)$/i, label: "Open Terminal", sheet: "settings", subTab: "terminal" },
    { re: /^(?:open|show|go to)\s+(?:the\s+)?(?:settings|preferences)$/i, label: "Open Settings", sheet: "settings", subTab: "voice" },
    { re: /^(?:open|show|go to)\s+(?:the\s+)?(?:connecter|connector|integrations|github|vercel|cloudflare)$/i, label: "Open Connecter", sheet: "connecter", subTab: "integrations" },
    { re: /^(?:open|show|go to)\s+(?:the\s+)?(?:skills|mcp|tools)$/i, label: "Open Skills & MCP", sheet: "connecter", subTab: "skills" },
    { re: /^(?:open|show|go to)\s+(?:the\s+)?(?:session|chat|history)$/i, label: "Open Session", sheet: "session", subTab: "chat" },
    { re: /^(?:open|show|go to)\s+(?:the\s+)?(?:memory|memories)$/i, label: "Open Memory", sheet: "session", subTab: "memory" },
    { re: /^(?:open|take|launch)\s+(?:the\s+)?(?:camera|photo|scanner)$/i, label: "Open Camera / Attach", sheet: "session" },
  ];

  for (const item of internalMap) {
    if (item.re.test(lower)) {
      if (item.label.includes("Camera")) {
        return {
          reply: `${address}, opening camera / image picker for you.`,
          action: { type: "open_camera", label: "Open Camera / Image" },
        };
      }
      return {
        reply: `${address}, opening ${item.label.replace("Open ", "")}.`,
        action: {
          type: "open_sheet",
          label: item.label,
          sheet: item.sheet,
          subTab: item.subTab,
        },
      };
    }
  }

  // External App / Website Launcher (English & Banglish)
  const launchMatch = lower.match(
    /^(?:open|launch|start|run|kholo|on koro)\s+(.+?)(?:\s+(?:app|website|site|kholo|open koro))?$/i
  );
  const banglishSuffixMatch = lower.match(
    /^(.+?)\s+(?:kholo|open koro|chalao|start koro)$/i
  );
  const rawTarget = (launchMatch?.[1] || banglishSuffixMatch?.[1] || "").trim();
  if (!rawTarget) return null;

  // Support "open youtube and search lofi" or "open maps for dhaka"
  const splitQuery = rawTarget.match(
    /^([a-z0-9\s]+?)\s+(?:for|and search|search|to find)\s+(.+)$/i
  );
  const appName = (splitQuery?.[1] || rawTarget).trim();
  const queryArg = splitQuery?.[2]?.trim() || "";

  for (const app of APP_CATALOG) {
    if (app.names.some((n) => n === appName || appName === `the ${n}`)) {
      const targetUrl = queryArg && app.searchUrl ? app.searchUrl(queryArg) : app.url;
      const androidIntentUrl = app.androidPkg
        ? `intent://${targetUrl.replace(/^https?:\/\//, "")}#Intent;scheme=https;package=${app.androidPkg};S.browser_fallback_url=${encodeURIComponent(targetUrl)};end`
        : undefined;
      return {
        reply: queryArg
          ? `${address}, opening ${app.label} for "${queryArg}".`
          : `${address}, launching ${app.label}.`,
        action: {
          type: "open_url",
          label: `Open ${app.label}`,
          url: targetUrl,
          androidIntentUrl,
        },
      };
    }
  }

  // Domain fallback like "open openai.com"
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(appName)) {
    const cleanUrl = `https://${appName}`;
    return {
      reply: `${address}, opening ${appName}.`,
      action: {
        type: "open_url",
        label: `Open ${appName}`,
        url: cleanUrl,
      },
    };
  }

  return null;
}

/* -------------------------------------------------------------------------- */
/* Safe Allowlisted Mobile Terminal (Zero Shell Injection / Path-Confined)    */
/* -------------------------------------------------------------------------- */

function resolveSafeWorkspacePath(relInput: string): string | null {
  const cleaned = (relInput || ".").trim();
  const resolved = path.resolve(WORKSPACE_ROOT, cleaned);
  if (
    resolved !== WORKSPACE_ROOT &&
    !resolved.startsWith(WORKSPACE_ROOT + path.sep)
  ) {
    return null;
  }
  const baseName = path.basename(resolved);
  if (
    baseName.startsWith(".env") ||
    baseName === ".jarvis-state.json" ||
    resolved.includes(`${path.sep}.git${path.sep}`)
  ) {
    return null;
  }
  return resolved;
}

export interface TerminalContextHooks {
  geminiModel: string;
  memoriesCount: number;
  skills: CustomSkill[];
  mcpServers: McpServerItem[];
  searchWeb: (q: string) => Promise<string | null>;
  evalMath: (expr: string) => number | null;
}

export async function runSafeTerminalCommand(
  rawCmd: string,
  hooks: TerminalContextHooks
): Promise<{ output: string; ok: boolean }> {
  const trimmed = rawCmd.trim();
  if (!trimmed) {
    return { output: "Enter a command. Type 'help' for available commands.", ok: true };
  }

  const parts = trimmed.split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const rest = trimmed.slice(parts[0].length).trim();

  switch (cmd) {
    case "help":
      return {
        ok: true,
        output: [
          "JARVIS Safe Terminal Commands:",
          "  status            - System, AI, GitHub, Vercel, Cloudflare & MCP health",
          "  ls [dir]          - List workspace directory files",
          "  cat <file>        - Read a workspace file (secrets excluded)",
          "  pwd | date | whoami | node -v | uptime",
          "  dns <domain>      - Resolve DNS IP for a public host",
          "  gh repos          - List recent GitHub repositories",
          "  vercel projects   - List Vercel projects & deployments",
          "  cf zones          - List Cloudflare zones",
          "  mcp list          - List connected MCP servers & tools",
          "  skills list       - List configured custom skills",
          "  search <query>    - Search the web",
          "  calc <expr>       - Evaluate arithmetic expression",
        ].join("\n"),
      };

    case "pwd":
      return { ok: true, output: "/app/jarvis-workspace" };

    case "date":
      return { ok: true, output: new Date().toString() };

    case "whoami":
      return { ok: true, output: "jarvis@mobile-hud (Arian Ahamed Ayan)" };

    case "uptime":
      return {
        ok: true,
        output: `Server uptime: ${Math.floor(process.uptime())}s | Node ${process.version}`,
      };

    case "node":
      return { ok: true, output: `Node.js ${process.version}` };

    case "status": {
      const integrations = getIntegrationsStatus(hooks.geminiModel);
      const lines = [
        `JARVIS Core: ONLINE (Node ${process.version})`,
        ...integrations.map(
          (i) => `  • ${i.name}: ${i.configured ? "CONNECTED" : "NOT SET"} (${i.summary})`
        ),
        `  • Custom Skills: ${hooks.skills.filter((s) => s.enabled).length} enabled`,
        `  • MCP Servers: ${hooks.mcpServers.filter((m) => m.enabled).length} active`,
        `  • Long-term Memories: ${hooks.memoriesCount}`,
      ];
      return { ok: true, output: lines.join("\n") };
    }

    case "ls": {
      const target = resolveSafeWorkspacePath(rest || ".");
      if (!target || !fs.existsSync(target)) {
        return { ok: false, output: "Directory not found or access restricted." };
      }
      const stat = fs.statSync(target);
      if (!stat.isDirectory()) {
        return { ok: true, output: path.basename(target) };
      }
      const entries = fs
        .readdirSync(target, { withFileTypes: true })
        .filter((e) => !e.name.startsWith(".env") && e.name !== ".jarvis-state.json" && e.name !== "node_modules")
        .slice(0, 60)
        .map((e) => (e.isDirectory() ? `${e.name}/` : e.name));
      return { ok: true, output: entries.join("  ") || "(empty)" };
    }

    case "cat": {
      if (!rest) return { ok: false, output: "Usage: cat <relative-file-path>" };
      const target = resolveSafeWorkspacePath(rest);
      if (!target || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
        return { ok: false, output: "File not found or restricted." };
      }
      const content = fs.readFileSync(target, "utf8");
      return {
        ok: true,
        output: content.slice(0, 3200) + (content.length > 3200 ? "\n... [truncated]" : ""),
      };
    }

    case "dns":
    case "ping": {
      const host = rest.replace(/^https?:\/\//i, "").split("/")[0].trim();
      if (!host || !/^[a-zA-Z0-9.-]{2,120}$/.test(host) || isPrivateHost(host)) {
        return { ok: false, output: "Provide a valid public domain name." };
      }
      try {
        const res = await dns.lookup(host);
        return { ok: true, output: `${host} -> ${res.address} (IPv${res.family})` };
      } catch (err: unknown) {
        return {
          ok: false,
          output: err instanceof Error ? err.message : "DNS lookup failed.",
        };
      }
    }

    case "gh":
    case "github": {
      const res = await queryGitHubSummary();
      return { ok: res.ok, output: res.text };
    }

    case "vercel": {
      const res = await queryVercelSummary();
      return { ok: res.ok, output: res.text };
    }

    case "cf":
    case "cloudflare": {
      const res = await queryCloudflareSummary();
      return { ok: res.ok, output: res.text };
    }

    case "mcp": {
      if (hooks.mcpServers.length === 0) {
        return {
          ok: true,
          output: "No MCP servers connected yet. Add one in Connecter -> Skills & MCP.",
        };
      }
      const lines = hooks.mcpServers.map(
        (m, i) =>
          `${i + 1}. ${m.name} (${m.enabled ? "ON" : "OFF"}) - ${m.tools.length} tools\n   ${m.url}${
            m.tools.length ? `\n   Tools: ${m.tools.map((t) => t.name).join(", ")}` : ""
          }`
      );
      return { ok: true, output: lines.join("\n") };
    }

    case "skills": {
      if (hooks.skills.length === 0) {
        return {
          ok: true,
          output: "No custom skills configured yet. Create one in Connecter -> Skills & MCP.",
        };
      }
      const lines = hooks.skills.map(
        (s, i) =>
          `${i + 1}. ${s.name} [trigger: "${s.trigger}"] (${s.enabled ? "ON" : "OFF"})${
            s.description ? `\n   ${s.description}` : ""
          }`
      );
      return { ok: true, output: lines.join("\n") };
    }

    case "search": {
      if (!rest) return { ok: false, output: "Usage: search <query>" };
      const res = await hooks.searchWeb(rest);
      return res
        ? { ok: true, output: res }
        : { ok: false, output: "No results found." };
    }

    case "calc": {
      if (!rest) return { ok: false, output: "Usage: calc <expression>" };
      const val = hooks.evalMath(rest);
      return val !== null
        ? { ok: true, output: `${rest} = ${val}` }
        : { ok: false, output: "Invalid arithmetic expression." };
    }

    default:
      return {
        ok: false,
        output: `Unknown command "${cmd}". Type 'help' to see supported terminal commands.`,
      };
  }
}
