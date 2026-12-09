const STORAGE_KEY_SERVER_URL = "jarvis_backend_url";

export function getConfiguredBackendUrl(): string {
  if (typeof window !== "undefined") {
    const saved = localStorage.getItem(STORAGE_KEY_SERVER_URL)?.trim();
    if (saved) return saved.replace(/\/$/, "");
  }
  const envUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  return envUrl ? envUrl.replace(/\/$/, "") : "";
}

export function setConfiguredBackendUrl(url: string) {
  if (typeof window === "undefined") return;
  const cleaned = url.trim().replace(/\/$/, "");
  if (!cleaned) {
    localStorage.removeItem(STORAGE_KEY_SERVER_URL);
  } else {
    localStorage.setItem(STORAGE_KEY_SERVER_URL, cleaned);
  }
}

export function apiUrl(path: string): string {
  const base = getConfiguredBackendUrl();
  if (!base) return path;
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export function liveWsUrl(): string {
  const base = getConfiguredBackendUrl();
  if (base) {
    try {
      const parsed = new URL(base);
      const wsProto = parsed.protocol === "https:" ? "wss:" : "ws:";
      return `${wsProto}//${parsed.host}/api/live`;
    } catch {
      // Fallback to current host
    }
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/api/live`;
}
