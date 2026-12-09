/**
 * Voice Intelligence Modules migrated from https://github.com/jarvis799/Jarvis.git
 * (StopCommandMatcher.kt, IntentClassifier.kt, WakePhraseMatcher.kt)
 */

const NAMED_STOP = [
  "jarvis stop",
  "jarvis, stop",
  "stop jarvis",
  "stop, jarvis",
  "jarvis thamo",
  "jarvis থামো",
  "jarvis ruk",
  "jarvis ruko",
  "jarvis ruk jao",
  "jarvis band karo",
  "jarvis bondho koro",
  "जार्विस रुको",
  "জার্ভিস থামো",
];

const BARE_STOP = new Set([
  "stop",
  "stop it",
  "stop now",
  "stop please",
  "please stop",
  "thamo",
  "thamao",
  "tham",
  "thamo please",
  "bondho koro",
  "band karo",
  "থামো",
  "থাম",
  "বন্ধ করো",
  "रुको",
  "रुक",
  "बंद करो",
  "बस करो",
  "बस",
]);

const DEVICE_OBJECTS = [
  "music",
  "song",
  "gan",
  "गाना",
  "গান",
  "মিউজিক",
  "video",
  "ভিডিও",
  "alarm",
  "timer",
  "phone",
  "ফোন",
  "wifi",
  "wi-fi",
  "bluetooth",
  "call",
  "media",
  "playback",
  "podcast",
];

function normalizeStopText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Context-aware STOP detection (English, Bengali, Hindi, Banglish/Hinglish).
 * Named stops always trigger; bare stops only trigger while JARVIS is speaking/working.
 */
export function isStopCommand(text: string, workActive: boolean): boolean {
  const normalized = normalizeStopText(text);
  if (!normalized) return false;
  if (normalized.split(" ").length > 4) return false;
  if (DEVICE_OBJECTS.some((obj) => normalized.includes(obj))) return false;
  if (
    NAMED_STOP.some(
      (s) =>
        normalized === s ||
        normalized.startsWith(`${s} `) ||
        normalized.endsWith(` ${s}`)
    )
  ) {
    return true;
  }
  if (BARE_STOP.has(normalized)) return workActive;
  return false;
}

const WAKE_ALIASES = new Set([
  "jarvis",
  "jarbis",
  "jervis",
  "jarwis",
  "zarvis",
  "javis",
  "jarvi",
  "jarvish",
]);

export function containsWakeWord(text: string): boolean {
  const words = text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  return words.some((w) => WAKE_ALIASES.has(w));
}
