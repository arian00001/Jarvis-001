/**
 * Port of memory/MemoryRetention.kt from jarvis799/Jarvis.
 *
 * The retention window is a guaranteed minimum availability, never an automatic
 * wipe: nothing is deleted until this policy runs, and only memories older than
 * the window go. Memories without a usable timestamp are always kept.
 */

export const DEFAULT_RETENTION_DAYS = 30;
const DAY_MS = 86_400_000;

export interface RetainedMemory {
  createdAtMs?: number;
  createdAt?: string;
}

export function retentionDays(raw: string | undefined = process.env.JARVIS_MEMORY_RETENTION_DAYS): number {
  const days = Number.parseInt(String(raw ?? ""), 10);
  return Number.isFinite(days) && days >= 1 ? days : DEFAULT_RETENTION_DAYS;
}

export function cutoff(now: number, days: number = DEFAULT_RETENTION_DAYS): number {
  return now - days * DAY_MS;
}

function timestampOf(memory: RetainedMemory): number | null {
  if (typeof memory.createdAtMs === "number" && Number.isFinite(memory.createdAtMs)) {
    return memory.createdAtMs;
  }
  const parsed = memory.createdAt ? Date.parse(memory.createdAt) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

export function pruneMemories<T extends RetainedMemory>(
  memories: T[],
  options: { now?: number; days?: number } = {}
): { kept: T[]; deleted: number; days: number } {
  const days = options.days ?? retentionDays();
  const limit = cutoff(options.now ?? Date.now(), days);
  const kept = memories.filter((memory) => {
    const timestamp = timestampOf(memory);
    return timestamp === null || timestamp >= limit;
  });
  return { kept, deleted: memories.length - kept.length, days };
}
