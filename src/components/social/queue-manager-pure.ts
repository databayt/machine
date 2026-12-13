// social — the queue manager's pure half (no React, no IPC, so node can test it): the filters, the schedule a "spread" makes, which of a
// selection can move, be archived or deleted, the batches kun accepts, and the post type Edit hands back to the Post tab.
import { isMovable, MIN_AHEAD, planMove } from "./queue-pure.ts"
import { isVideoUrl } from "./pure.ts"
import type { QueueItem, QueueMove, QueueState } from "./types.ts"

/** kun takes at most this many posts in one `move`. */
export const BATCH = 50

export type PostType = "image" | "video" | "text"
export type Filter = { channel: string | null; brand: string | null; state: QueueState | null; type: PostType | null }
export const NO_FILTER: Filter = { channel: null, brand: null, state: null, type: null }
export const isFiltered = (f: Filter): boolean => f.channel !== null || f.brand !== null || f.state !== null || f.type !== null

/** What a post carries: a video if any piece is one, else a picture, else words only. */
export const typeOf = (x: Pick<QueueItem, "mediaUrls">): PostType => (x.mediaUrls.some(isVideoUrl) ? "video" : x.mediaUrls.length ? "image" : "text")

/** Whether a list reads right to left: most of its posts are written in Arabic letters (the dialog then flips, close and scrollbar too). */
export const readsRtl = (texts: string[]): boolean => {
  const written = texts.filter((t) => /\p{L}/u.test(t))
  return written.length > 0 && written.filter((t) => /[\u0600-\u06FF]/.test(t)).length * 2 > written.length
}

/** The Post tab's `format` pick for a post's media (the nine types: text, image, gallery, video). */
export const formatOf = (urls: string[]): "text" | "image" | "gallery" | "video" => (urls.some(isVideoUrl) ? "video" : urls.length > 1 ? "gallery" : urls.length === 1 ? "image" : "text")

/** The posts that pass every filter that is set; a draft has no channel yet, so a platform filter leaves drafts out. Order kept. */
export const filterItems = (list: QueueItem[], f: Filter): QueueItem[] =>
  list.filter((x) => (f.channel === null || x.channel === f.channel) && (f.brand === null || x.brand === f.brand) && (f.state === null || x.state === f.state) && (f.type === null || typeOf(x) === f.type))

/** The choices a filter row offers, from what the queue holds: each value once, in first-seen order. */
export const distinct = (list: QueueItem[], pick: (x: QueueItem) => string | null): string[] => [...new Set(list.map(pick).filter((v): v is string => !!v))]

const ms = (iso: string | null): number => new Date(iso ?? "").getTime()

/** `n` times from `start`, `every` ms apart. */
export const spreadTimes = (n: number, start: number, every: number): number[] => Array.from({ length: Math.max(0, n) }, (_, i) => start + i * every)

export type Plan = { moves: QueueMove[]; /** The posts that cannot move (locked, sent, too soon, no date). */ skipped: QueueItem[]; /** The schedule starts less than two minutes ahead (or the interval is not positive): nothing is planned. */ refused: "past" | "interval" | null }

const kindOf = (x: QueueItem): QueueMove["kind"] => (x.source === "draft" ? "draft" : "scheduled")

/** The selection, in the list's order, split into who may move and who may not. */
function split(list: QueueItem[], keys: Set<string>, now: number) {
  const chosen = list.filter((x) => keys.has(x.key))
  return { go: chosen.filter((x) => isMovable(x, now)), skipped: chosen.filter((x) => !isMovable(x, now)) }
}

/** Spread: the selection, in its order, takes `start`, `start + every`, ... Only the posts whose time changes are returned. */
export function planSpread(list: QueueItem[], keys: Set<string>, start: number, every: number, now: number = Date.now()): Plan {
  const { go, skipped } = split(list, keys, now)
  if (!(every > 0) || !Number.isFinite(every)) return { moves: [], skipped, refused: "interval" }
  if (!Number.isFinite(start) || start < now + MIN_AHEAD) return { moves: [], skipped, refused: "past" }
  const times = spreadTimes(go.length, start, every)
  const moves = go.flatMap((x, i) => (ms(x.when) === times[i] ? [] : [{ kind: kindOf(x), id: x.id, from: x.when, at: new Date(times[i] as number).toISOString() }]))
  return { moves, skipped, refused: null }
}

/** Move to a date: each post keeps its time of day (in the local zone) and takes the day `y-m-d`. A day that leaves a post under two minutes ahead refuses. */
export function planToDate(list: QueueItem[], keys: Set<string>, day: string, now: number = Date.now()): Plan {
  const { go, skipped } = split(list, keys, now)
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (!m) return { moves: [], skipped, refused: "past" }
  const at = go.map((x) => {
    const d = new Date(x.when as string)
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), d.getHours(), d.getMinutes(), 0, 0).getTime()
  })
  if (at.some((t) => !(t >= now + MIN_AHEAD))) return { moves: [], skipped, refused: "past" }
  const moves = go.flatMap((x, i) => (ms(x.when) === at[i] ? [] : [{ kind: kindOf(x), id: x.id, from: x.when, at: new Date(at[i] as number).toISOString() }]))
  return { moves, skipped, refused: null }
}

/** A drag: the post `key` is dropped on the post `onto`; the dates stay and the posts take them in the new order (the Queue's own rule). */
export const planDrop = (list: QueueItem[], key: string, onto: string, now: number = Date.now()): QueueMove[] => {
  const to = list.findIndex((x) => x.key === onto)
  return to < 0 ? [] : planMove(list, key, to, now)
}

/** Posts kun may send back to waiting (a scheduled or failed variant that is not locked). */
export const archivable = (x: QueueItem): boolean => !x.locked && x.source === "variant" && (x.state === "scheduled" || x.state === "failed")

/** Splits a long list into batches kun accepts. */
export function chunk<T>(list: T[], n: number = BATCH): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n))
  return out
}

/** The index of the box nearest to a point (by the distance from the box's edges); -1 for none. Reads the boxes' own places, so it is right in a right-to-left grid. */
export function indexAtPoint(rects: { left: number; right: number; top: number; bottom: number }[], x: number, y: number): number {
  let best = -1
  let gap = Infinity
  rects.forEach((r, i) => {
    const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0
    const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0
    const d = Math.hypot(dx, dy)
    if (d < gap) {
      gap = d
      best = i
    }
  })
  return best
}
