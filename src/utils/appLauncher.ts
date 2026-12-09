import { HudAction, HudSheetType } from "../types";

export interface HudActionHandlers {
  onOpenSheet: (sheet: HudSheetType, subTab?: string) => void;
  onOpenCamera: () => void;
}

export function isSafeActionHref(raw?: string): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (/^(?:https?:\/\/|intent:\/\/|tel:|mailto:)/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export function resolvePlatformActionHref(action: HudAction): string | null {
  const isAndroid =
    typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
  if (isAndroid && action.androidIntentUrl) {
    const safeIntent = isSafeActionHref(action.androidIntentUrl);
    if (safeIntent) return safeIntent;
  }
  return isSafeActionHref(action.url);
}

export function triggerSafeAnchorNavigation(href: string): void {
  const safeHref = isSafeActionHref(href);
  if (!safeHref || typeof document === "undefined") return;
  const anchor = document.createElement("a");
  anchor.href = safeHref;
  if (/^https?:/i.test(safeHref)) {
    anchor.target = "_blank";
  }
  anchor.rel = "noopener noreferrer";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
  }
}

export function executeHudAction(
  action: HudAction | undefined,
  handlers: HudActionHandlers
): boolean {
  if (!action) return false;

  if (action.type === "open_sheet" && action.sheet) {
    handlers.onOpenSheet(action.sheet, action.subTab);
    return true;
  }

  if (action.type === "open_camera") {
    handlers.onOpenCamera();
    return true;
  }

  if (action.type === "open_url") {
    const href = resolvePlatformActionHref(action);
    if (href) {
      triggerSafeAnchorNavigation(href);
      return true;
    }
  }

  return false;
}
