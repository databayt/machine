// resume — pure helpers of the Sessions screen: relative time, search, and the resume-all queue
// (node --test src/components/sessions/resume.test.ts). No React, no IPC.

/** The prompt a resumed session gets: the prompt formula, English, one line each way. */
export const RESUME_PROMPT = "Continue where you left off. If the work is already finished, reply with one line saying so."

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31_536_000],
  ["month", 2_592_000],
  ["week", 604_800],
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
]

/** "5 minutes ago" / "قبل ٥ دقائق": `sec` and `now` are seconds since the epoch; under a minute reads as "now". */
export function relativeTime(sec: number, now: number, isAr: boolean): string {
  const rtf = new Intl.RelativeTimeFormat(isAr ? "ar" : "en", { numeric: "auto" })
  const diff = Math.round(sec - now)
  const abs = Math.abs(diff)
  for (const [unit, size] of UNITS) {
    if (abs >= size) return rtf.format(Math.trunc(diff / size), unit)
  }
  return rtf.format(0, "second")
}

/** Case-insensitive match of the query against title, department and repo; an empty query keeps everything. */
export function filterSessions<T extends { title?: string | null; department?: string | null; repo?: string | null }>(rows: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase()
  if (!q) return [...rows]
  return rows.filter((s) => [s.title, s.department, s.repo].some((v) => (v ?? "").toLowerCase().includes(q)))
}

/** A failed run: an `error` event, or `done` with ok false. */
export function isFailure(event: { kind: string; ok?: boolean }): boolean {
  return event.kind === "error" || (event.kind === "done" && event.ok === false)
}

/**
 * Runs `worker` over `items` with at most `limit` in flight. Stops starting new ones once `isCancelled()`;
 * resolves with the items that were never started. Worker errors are the worker's to handle.
 */
export async function runQueue<T>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<void>,
  isCancelled: () => boolean = () => false,
): Promise<T[]> {
  let next = 0
  const lane = async () => {
    while (!isCancelled() && next < items.length) {
      const item = items[next++]
      await worker(item)
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, lane))
  return items.slice(next)
}
