// production — the words of the Queue and Tools rows. Pure: no React, no IPC
// (node --test src/components/production/queue.test.ts).
import { copy } from "./config.ts"

type Say = { en: string; ar: string }

/** Whole days between an ISO time and now; 0 for a time in the future or one that does not parse. */
export function ageDays(iso: string, now: number): number {
  const t = Date.parse(iso)
  return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / 86_400_000)) : 0
}

/**
 * A count of days in plain words. Arabic follows its number rules (1, 2, 3 to 10, 11 and up); `after` is the form
 * that follows "منذ" (the dual changes there).
 */
export function dayWords(n: number, isAr: boolean, after = false): string {
  if (!isAr) return n === 0 ? copy.today.en : n === 1 ? "1 day" : `${n} days`
  if (n === 0) return copy.today.ar
  if (n === 1) return "يوم"
  if (n === 2) return after ? "يومين" : "يومان"
  return n <= 10 ? `${n} أيام` : `${n} يوماً`
}

interface Line {
  kind: string
  stage: string
  days: number | null
  since: string
}

/** One line under a row: "script gate · 21 days" for a gate or a series, "next: storyboard · 3 days ago" for a film whose next stage is open. */
export function queueLine(r: Line, isAr: boolean, now: number): string {
  if (r.kind === "gate" || r.kind === "series") {
    const n = r.days ?? ageDays(r.since, now)
    return isAr ? `${copy.gateWord.ar} ${r.stage} · ${dayWords(n, true)}` : `${r.stage} ${copy.gateWord.en} · ${dayWords(n, false)}`
  }
  const n = ageDays(r.since, now)
  const ago: Say = { en: n === 0 ? copy.today.en : `${dayWords(n, false)} ago`, ar: n === 0 ? copy.today.ar : `منذ ${dayWords(n, true, true)}` }
  return isAr ? `${copy.nextWord.ar}: ${r.stage} · ${ago.ar}` : `${copy.nextWord.en}: ${r.stage} · ${ago.en}`
}

/** The word for a readiness level; any level but ok and warn reads as a failure. */
export function levelWord(level: string): Say {
  return level === "ok" ? copy.levelOk : level === "warn" ? copy.levelWarn : copy.levelFail
}

/** How a paid tool reads: it spends money, so it only ever says whether it is set up. */
export const paidWord = (ready: boolean): Say => (ready ? copy.paidSetUp : copy.paidNotSetUp)
