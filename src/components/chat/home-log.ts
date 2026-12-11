// chat — what the home remembers about its options on this computer: how often each was shown, picked and dismissed.
// The ranker reads it as `LogItem`s (stale, dismissed). Pure: no React, no IPC (node --test src/components/chat/home-log.test.ts);
// the caller reads and writes localStorage (`kun.home.shown.<dept>`, `kun.home.log.<dept>`).
import type { LogItem } from "./score.ts"

/** The most times an id's "shown" count grows: older history adds nothing to staleness. */
export const SHOWN_CAP = 20
/** The most ids kept per department. */
export const LOG_MAX_IDS = 200

export interface HomeLog {
  shown: Record<string, number>
  picks: Record<string, number>
  dismissals: Record<string, number>
  lastDismiss: Record<string, number>
}

export const EMPTY_LOG: HomeLog = { shown: {}, picks: {}, dismissals: {}, lastDismiss: {} }

export const shownKey = (dept: string): string => `kun.home.shown.${dept}`
export const logKey = (dept: string): string => `kun.home.log.${dept}`

const numMap = (v: unknown): Record<string, number> => {
  const out: Record<string, number> = {}
  if (v && typeof v === "object" && !Array.isArray(v)) for (const [k, x] of Object.entries(v)) if (typeof x === "number" && Number.isFinite(x) && x >= 0) out[k] = x
  return out
}

/** Tolerant: anything that is not the stored shape reads as empty. */
export function parseLog(shownRaw: string | null | undefined, logRaw: string | null | undefined): HomeLog {
  const json = (s: string | null | undefined): unknown => {
    try {
      return s ? JSON.parse(s) : null
    } catch {
      return null
    }
  }
  const l = json(logRaw) as Record<string, unknown> | null
  return {
    shown: numMap(json(shownRaw)),
    picks: numMap(l?.picks),
    dismissals: numMap(l?.dismissals),
    lastDismiss: numMap(l?.lastDismiss),
  }
}

/** The ranker's view of the log. */
export function logItems(l: HomeLog): LogItem[] {
  const ids = new Set([...Object.keys(l.shown), ...Object.keys(l.picks), ...Object.keys(l.dismissals)])
  return [...ids].map((id) => ({ id, shown: l.shown[id] ?? 0, picks: l.picks[id] ?? 0, dismissals: l.dismissals[id] ?? 0, lastDismissMs: l.lastDismiss[id] ?? 0 }))
}

const trim = (m: Record<string, number>): Record<string, number> => {
  const keys = Object.keys(m)
  if (keys.length <= LOG_MAX_IDS) return m
  return Object.fromEntries(keys.slice(keys.length - LOG_MAX_IDS).map((k) => [k, m[k]!]))
}

/** The ids on screen were shown once more (capped). */
export function bumpShown(l: HomeLog, ids: readonly string[]): HomeLog {
  const shown = { ...l.shown }
  for (const id of new Set(ids)) shown[id] = Math.min(SHOWN_CAP, (shown[id] ?? 0) + 1)
  return { ...l, shown: trim(shown) }
}

export function recordPick(l: HomeLog, id: string): HomeLog {
  return { ...l, picks: trim({ ...l.picks, [id]: (l.picks[id] ?? 0) + 1 }) }
}

export function recordDismiss(l: HomeLog, id: string, nowMs: number): HomeLog {
  return { ...l, dismissals: trim({ ...l.dismissals, [id]: (l.dismissals[id] ?? 0) + 1 }), lastDismiss: trim({ ...l.lastDismiss, [id]: nowMs }) }
}

/** How long the three stay the same before they count as an impression: the reshuffles while a person types do not. */
export const SHOWN_DEBOUNCE_MS = 1500

/** The ordered ids as one string: two impressions are the same when it is. */
export const impressionKey = (ids: readonly string[]): string => ids.join("|")

/** An impression is worth a log line when something with a formula id is on screen and the order is not the last one logged. */
export const shouldLogShown = (ids: readonly string[], lastKey: string | undefined): boolean =>
  ids.some((id) => id !== "") && impressionKey(ids) !== lastKey

/** The reader's list the ranker may use: only for the department it ran in, and only while the box has words. */
export function readFor<T>(stored: { dept: string; items: T[] }, dept: string, boxHas: boolean, none: T[]): T[] {
  return boxHas && stored.dept === dept ? stored.items : none
}

/** What goes into the two storage keys. */
export const serializeLog = (l: HomeLog): { shown: string; log: string } => ({
  shown: JSON.stringify(l.shown),
  log: JSON.stringify({ picks: l.picks, dismissals: l.dismissals, lastDismiss: l.lastDismiss }),
})
