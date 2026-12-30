// social — the Queue's pure half: drafts and variants as one list, its order, which posts may move, and the drag's rule (no React,
// no IPC, so node can test it). The rule: dates stay, posts move between them; only future-dated, unlocked posts of one brand.
import type { AnsweredDraft, QueueItem, QueueMove, QueueState, QueuedVariant } from "./types.ts"

/** kun refuses a move to less than two minutes ahead, so a post nearer than that stays put. */
export const MIN_AHEAD = 2 * 60_000

const ms = (iso: string | null | undefined): number => {
  const t = new Date(iso ?? "").getTime()
  return Number.isFinite(t) ? t : 0
}

/** A variant as a queue item. An older kun sends no `error`, `url` or `locked`: they read as none, none and not locked. */
export const itemOfVariant = (v: QueuedVariant): QueueItem => ({
  key: `v:${v.id}`,
  source: "variant",
  id: v.id,
  state: v.kind,
  brand: v.brand,
  channel: v.channel,
  text: v.text ?? "",
  lang: null,
  mediaUrls: Array.isArray(v.mediaUrls) ? v.mediaUrls : [],
  when: v.when || null,
  error: v.error ?? null,
  url: v.url ?? null,
  locked: v.locked === true,
  draft: null,
  ad: v.ad ?? null,
  adEligible: v.adEligible === true,
})

/** The language a draft shows in: Arabic first, English when there is no Arabic. */
export const draftLang = (d: Pick<AnsweredDraft, "ar" | "en">): "ar" | "en" | null => (d.ar?.trim() ? "ar" : d.en?.trim() ? "en" : null)

/** An answered draft as a waiting item; null when it has no text at all. */
export function itemOfDraft(d: AnsweredDraft): QueueItem | null {
  const lang = draftLang(d)
  if (!lang) return null
  return {
    key: `d:${d.id}`,
    source: "draft",
    id: d.id,
    state: "waiting",
    brand: d.brand,
    channel: null,
    text: d[lang],
    lang,
    mediaUrls: Array.isArray(d.mediaUrls) ? d.mediaUrls : [],
    when: d.plannedFor || null,
    error: null,
    url: null,
    locked: false,
    draft: d,
  }
}

const rank = (x: QueueItem): number => (x.state === "failed" ? 0 : x.state === "published" ? 3 : x.state === "waiting" && !x.when ? 2 : 1)

/**
 * One list. Failed posts first (a person should notice them), then the timeline by date, soonest first: scheduled and sending
 * posts and the waiting drafts that have a planned date (so a drag is seen where it lands), then the waiting drafts with no
 * date, then published posts, newest first.
 */
export function mergeQueue(drafts: AnsweredDraft[], variants: QueuedVariant[]): QueueItem[] {
  const all = [...variants.map(itemOfVariant), ...drafts.map(itemOfDraft).filter((x): x is QueueItem => x !== null)]
  return all.sort((a, b) => {
    const ra = rank(a)
    const rb = rank(b)
    if (ra !== rb) return ra - rb
    if (ra === 1) return ms(a.when) - ms(b.when) || (a.source === b.source ? 0 : a.source === "variant" ? -1 : 1) || a.id.localeCompare(b.id)
    if (ra === 2) return ms(b.draft?.answeredAt ?? b.draft?.createdAt) - ms(a.draft?.answeredAt ?? a.draft?.createdAt) || a.id.localeCompare(b.id)
    return ms(b.when) - ms(a.when) || a.id.localeCompare(b.id)
  })
}

/**
 * Where the queue opens: the first post still to go out whose date is today (from the start of the local day) or later. What is
 * before it (failed, missed) stays one step back. With nothing ahead, the last missed post; with no dates at all, the first post.
 */
export function startIndex(list: QueueItem[], now: number = Date.now()): number {
  const today = new Date(now).setHours(0, 0, 0, 0)
  const dated = (x: QueueItem) => !!x.when && x.state !== "failed" && x.state !== "published"
  const next = list.findIndex((x) => dated(x) && ms(x.when) >= today)
  return next >= 0 ? next : Math.max(0, list.findLastIndex(dated))
}

/** Whether a post may be dragged: waiting with a planned date, or scheduled, at least two minutes ahead and not locked by kun. */
export const isMovable = (x: QueueItem, now: number = Date.now()): boolean =>
  !x.locked && (x.state === "scheduled" || (x.state === "waiting" && x.source === "draft")) && !!x.when && ms(x.when) > now + MIN_AHEAD

/** The list with one post moved from index `from` to index `to` (both clamped to the list). */
export function arrayMove<T>(list: T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length) return list
  const t = Math.max(0, Math.min(list.length - 1, to))
  const out = list.slice()
  const [x] = out.splice(from, 1)
  out.splice(t, 0, x as T)
  return out
}

/**
 * The drag: the post `key` is dropped at index `to` of the list. Among the posts that may move, of the dragged post's brand, the
 * dates stay where they are and the posts take them in their new order. Returns only the posts whose time changed (empty: nothing
 * to do, or the drag is not allowed).
 */
export function planMove(list: QueueItem[], key: string, to: number, now: number = Date.now()): QueueMove[] {
  const from = list.findIndex((x) => x.key === key)
  const dragged = list[from]
  if (!dragged || !isMovable(dragged, now)) return []
  const same = (x: QueueItem) => x.brand === dragged.brand && isMovable(x, now)
  const before = list.filter(same)
  const dates = before.map((x) => ms(x.when)).sort((a, b) => a - b)
  const after = arrayMove(list, from, to).filter(same)
  const moves: QueueMove[] = []
  after.forEach((x, i) => {
    const at = dates[i] as number
    if (ms(x.when) !== at) moves.push({ kind: x.source === "draft" ? "draft" : "scheduled", id: x.id, from: x.when, at: new Date(at).toISOString() })
  })
  return moves
}

/** The list index a keyboard step takes the post to: the next movable post of the same brand in that direction; null when there is none. */
export function keyTarget(list: QueueItem[], key: string, dir: 1 | -1, now: number = Date.now()): number | null {
  const from = list.findIndex((x) => x.key === key)
  const x = list[from]
  if (!x || !isMovable(x, now)) return null
  for (let i = from + dir; i >= 0 && i < list.length; i += dir) {
    const y = list[i] as QueueItem
    if (y.brand === x.brand && isMovable(y, now)) return i
  }
  return null
}

/** The list with the moves applied to the posts' times (the optimistic view). */
export function applyMoves(list: QueueItem[], moves: QueueMove[]): QueueItem[] {
  if (!moves.length) return list
  const at = new Map(moves.map((m) => [`${m.kind === "draft" ? "d" : "v"}:${m.id}`, m.at]))
  return list.map((x) => (at.has(x.key) ? { ...x, when: at.get(x.key) as string } : x))
}

/** Re-sorts items the way [`mergeQueue`] does (after an optimistic move). */
export function sortItems(list: QueueItem[]): QueueItem[] {
  const drafts = list.filter((x) => x.draft).map((x) => ({ ...(x.draft as AnsweredDraft), plannedFor: x.when }))
  const variants = list.filter((x) => !x.draft).map((x) => ({ id: x.id, kind: x.state as QueuedVariant["kind"], brand: x.brand, channel: x.channel ?? "", text: x.text, mediaUrls: x.mediaUrls, when: x.when ?? "", error: x.error, url: x.url, locked: x.locked }))
  return mergeQueue(drafts, variants)
}

// ---- direction -------------------------------------------------------------------------------------------

/** What an arrow key does to the index in the DOM order of a row: in a right-to-left row the first item is on the right. */
export function stepDelta(key: string, rtl: boolean): -1 | 0 | 1 {
  if (key !== "ArrowLeft" && key !== "ArrowRight") return 0
  const right = key === "ArrowRight"
  return right === rtl ? -1 : 1
}

/** The index of the box a pointer is over (by its x), or the nearest one's. Direction does not matter: it reads the boxes' own places. */
export function indexAtX(rects: { left: number; right: number }[], x: number): number {
  if (!rects.length) return -1
  let best = 0
  let gap = Infinity
  rects.forEach((r, i) => {
    const d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0
    if (d < gap) {
      gap = d
      best = i
    }
  })
  return best
}

/** The index to land on after a step, kept inside the list. */
export const clampIndex = (i: number, n: number): number => (n <= 0 ? 0 : Math.max(0, Math.min(n - 1, i)))

// ---- the post, in words ----------------------------------------------------------------------------------

export const stateTone = (s: QueueState): "muted" | "ok" | "run" | "fail" => (s === "published" ? "ok" : s === "failed" ? "fail" : s === "waiting" || s === "paused" ? "muted" : "run")

/** The kind kun's `move` and `edit` take for a post: scheduled (a variant) or draft. */
export const opKind = (x: QueueItem): "scheduled" | "draft" => (x.source === "draft" ? "draft" : "scheduled")

/** Whether the text can be edited in place: a waiting draft or a scheduled post, never one on its way or gone. */
export const canEditText = (x: QueueItem): boolean => !x.locked && (x.state === "waiting" || x.state === "scheduled" || x.state === "paused")

/** Whether a failed or scheduled post may go back to waiting. */
export const canUnschedule = (x: QueueItem): boolean => !x.locked && x.source === "variant" && (x.state === "failed" || x.state === "scheduled")
