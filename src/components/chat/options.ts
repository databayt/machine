// chat — the home options. The ranker (`score.ts`) builds them from the station's `board --all`; this file keeps the row type
// and the older path (`optionsFromBoard`, `optionsFromQuick`, `mergeHome`) that still serves a kun with no `--all`.
// Pure: no React, no IPC (node --test src/components/chat/options.test.ts).
import type { IntentOption } from "../intent/types.ts"
import type { Board, BoardOption, QuickAction } from "../pack/types.ts"

/** The most options the home shows. */
export const MAX_OPTIONS = 3
/** The lowest switch confidence at which typed text is filled by the station instead of refined by a model. */
export const MATCH_MIN = 0.6

/** One row of the home list, whichever source it came from. */
export interface HomeOption {
  /** Unique within the list; the formula id for a station option. */
  key: string
  /** The formula id the tap fills (station), or null (a quick action). */
  formula: string | null
  /** The id the station log records: the formula id, or a quick action's own id; null when it has none. */
  logId: string | null
  label: string
  /** A lucide icon name from the formula; null for the keyword heuristics. */
  icon: string | null
  /** The slot values handed back to `fill`. */
  set: Record<string, string>
  /** A quick action's brief, written into the box as it is. */
  prompt: string | null
  /** The route to run it on, when the source names one. */
  route: string | null
  /** Quick actions still go through refine after a tap; station options never do. */
  refine: boolean
  /** The English label, the text a failed fill falls back to. */
  labelEn: string
  /** What a tap does; absent on the older path (formula: fill, else prompt). */
  kind?: "fill" | "prompt" | "open" | "run"
  /**
   * A row of the moment: the options of the detail being asked. ✕ on it passes over that detail and never hides the row for
   * the visit (its owner takes it away), so the next option with the same key still shows.
   */
  transient?: boolean
}

/** The key of an option of the detail `slot`. */
export const intentKey = (slot: string, value: string): string => `intent:${slot}:${value}`

/** The options of a detail (already cleaned: `cleanOptions`) as rows of the home list, one row each, in order. */
export const intentRows = (slot: string, options: readonly IntentOption[]): HomeOption[] =>
  options.map((o) => ({ key: intentKey(slot, o.value), formula: null, logId: null, label: o.label, icon: null, set: {}, prompt: null, route: null, refine: false, labelEn: o.label, transient: true }))

const clean = (s: string | null | undefined) => (s ?? "").trim()

/** The board's options as home rows, in the script's order, at most three, ids unique. */
export function optionsFromBoard(board: Board | null, isAr: boolean): HomeOption[] {
  const seen = new Set<string>()
  const out: HomeOption[] = []
  for (const o of board?.options ?? []) {
    if (!o.id || seen.has(o.id)) continue
    seen.add(o.id)
    const label = clean(isAr ? o.label_ar || o.label_en : o.label_en || o.label_ar)
    // A quick action the station ranked: its ready prompt goes into the box and is refined, like the pack's own.
    const quickPrompt = o.kind === "quick" ? clean(o.prompt) : ""
    if (quickPrompt) {
      out.push({
        key: o.id,
        formula: null,
        logId: o.id,
        label: label || o.id,
        icon: o.icon,
        set: {},
        prompt: quickPrompt,
        route: o.route,
        refine: true,
        labelEn: clean(o.label_en) || o.id,
      })
      continue
    }
    if (o.kind === "quick") continue
    out.push({
      key: o.id,
      formula: o.id,
      logId: o.id,
      label: label || o.id,
      icon: o.icon,
      set: { ...o.set },
      prompt: null,
      route: o.route,
      refine: false,
      labelEn: clean(o.label_en) || o.id,
    })
  }
  return out.slice(0, MAX_OPTIONS)
}

/** Today's quick-action logic: the repo's own actions, else the ones for any repo, first three. */
export function optionsFromQuick(all: QuickAction[], repo: string, isAr: boolean): HomeOption[] {
  const scoped = repo ? all.filter((q) => q.repos.includes(repo)) : []
  const shown = scoped.length ? scoped : all.filter((q) => q.repos.length === 0)
  return shown.slice(0, MAX_OPTIONS).map((q, i) => ({
    key: `${q.id ?? "quick"}:${i}:${q.prompt}`,
    formula: null,
    logId: q.id,
    label: clean(isAr ? q.label_ar || q.label_en : q.label_en || q.label_ar),
    icon: null,
    set: {},
    prompt: q.prompt,
    route: q.route,
    refine: true,
    labelEn: clean(q.label_en) || q.prompt,
  }))
}

/** The board when it has options, else the quick actions: other departments keep working. */
export function homeOptions(board: Board | null, quick: QuickAction[], repo: string, isAr: boolean): HomeOption[] {
  const fromBoard = optionsFromBoard(board, isAr)
  return fromBoard.length ? fromBoard : optionsFromQuick(quick, repo, isAr)
}

/**
 * The home's three rows, ranked rather than concatenated. "For you" (the turn) leads; the station's board follows in its
 * own order (it already ranks by the person's focus); the gate's pool fills a slot only when the board left one. With no
 * board (the call failed, or an older kun) the pool comes first and the pack's quick actions follow, as they always did.
 */
export function mergeHome(turn: HomeOption[], pool: HomeOption[], board: HomeOption[], fallback: HomeOption[] = []): HomeOption[] {
  const rest = board.length ? [...board, ...(board.length < MAX_OPTIONS ? pool : [])] : [...pool, ...fallback]
  const seen = new Set<string>()
  const out: HomeOption[] = []
  for (const o of [...turn, ...rest]) {
    if (seen.has(o.key)) continue
    seen.add(o.key)
    out.push(o)
  }
  return out.slice(0, MAX_OPTIONS)
}

/** `"Play"`, `"PlayIcon"`, `"play-circle"` → `"play"`, `"playcircle"`: one key per lucide icon. */
export function iconKey(name: string | null | undefined): string {
  return (name ?? "").replace(/icon$/i, "").replace(/[^a-z0-9]/gi, "").toLowerCase()
}

/** A station match is used only with an id and enough confidence. */
export function usableMatch(m: { id: string | null; confidence: number } | null): m is { id: string; confidence: number } {
  return !!m && !!m.id && Number.isFinite(m.confidence) && m.confidence >= MATCH_MIN
}

/** A board option's slots as the log and `fill` take them. */
export const slotsOf = (o: Pick<BoardOption, "set">): Record<string, string> => ({ ...o.set })
