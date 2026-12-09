/**
 * Port of agent/QuickGreetings.kt from jarvis799/Jarvis.
 *
 * A greeting carries no task, so it is answered here in one step instead of
 * making the owner wait for a whole model round trip.
 */

const HELLO =
  /^(hi|hello|hey|hlo|helo|hii|oi|oye|namaste|salam|assalamu alaikum|salamu alaikum)[\s,!.]*(jarvis|jervis|jarbis|jarwis|jarvi)?[\s,!.]*(are you there|you there|there|suno|sunno|kemon acho|kemon achho|kaise ho|how are you)?[\s,!?.]*$/i;

const MORNING = /^(good morning|good afternoon|good evening|good night)[\s,!.]*(jarvis)?[\s,!?.]*$/i;

const HOW_ARE_YOU =
  /^(jarvis[\s,!.]*)?(kemon acho|kemon achho|kaise ho|kaise hain|how are you|how are you doing)[\s,!?.]*$/i;

export function quickGreetingReply(input: string): string | null {
  const text = (input ?? "").trim();
  if (!text || text.length > 40) return null;

  if (HOW_ARE_YOU.test(text)) return "Bhalo achi Boss, ami ekdom ready. Apnar din kemon jacche?";

  if (MORNING.test(text)) {
    const lower = text.toLowerCase();
    if (lower.includes("night")) return "Shubho ratri Boss. Ami standby te achi.";
    if (lower.includes("afternoon")) return "Good afternoon Boss. Boliye, ki korte hobe?";
    if (lower.includes("evening")) return "Good evening Boss. Ami shunchhi.";
    return "Good morning Boss. Aj ki diye shuru korbo?";
  }

  if (HELLO.test(text)) return "Haan Boss, ami shunchhi. Boliye.";

  return null;
}
