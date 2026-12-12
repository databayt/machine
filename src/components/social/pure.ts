// social — the pure half: the view address, calendar weeks, drafts, the post bodies and times (no React, no IPC, so node can test it). The queue's own half is queue-pure.ts.
import type { AnsweredDraft, ApproveBody, Channel, L, LedgerRow, PendingDraft, PostBody, Product, QueueItem, Slot, SocialConfig } from "./types.ts"

/** The views of Social; each is a tab of the home page gear when Marketing is the selected department. */
export const SOCIAL_VIEWS = ["queue", "post", "calendar", "draft", "media", "measure", "ads"] as const
export type SocialView = (typeof SOCIAL_VIEWS)[number]
/** The tab source a view is drawn for (kun's registry sends it): `social-<view>`. */
export const SOCIAL_SOURCE_PREFIX = "social-"
export const socialSourceOf = (view: SocialView): string => `${SOCIAL_SOURCE_PREFIX}${view}`
/** The view a gear tab source draws, or null when it is no Social source. */
export const socialViewOfSource = (source: string | null): SocialView | null =>
  source && source.startsWith(SOCIAL_SOURCE_PREFIX) ? (SOCIAL_VIEWS.find((v) => v === source.slice(SOCIAL_SOURCE_PREFIX.length)) ?? null) : null

export const MAX_MEDIA = 10
export const MAX_TEXT = 4000
export const MAX_BRIEF = 2000
export const MIN_BRIEF = 3
export const MAX_INSTRUCTION = 1000

/** The text of an error a command rejected with. */
export const errorText = (e: unknown): string => (e instanceof Error ? e.message : typeof e === "string" ? e : "error")

/** The word for an id in a bilingual list (a brand or channel kun adds later still shows by its id). */
export function labelOf(list: { id: string; label: L }[], id: string, isAr: boolean): string {
  const x = list.find((i) => i.id === id)
  return x ? (isAr ? x.label.ar : x.label.en) : id
}

// ---- calendar ---------------------------------------------------------------------------------

/** The brand a slot key belongs to: `balqalam#003` → `balqalam`. */
export const brandOfSlot = (key: string): string => key.split("#")[0] ?? key

export type Week = { week: number; slots: Slot[] }

/** Slots grouped by week number (ascending), each week in plan order (seq, then key). */
export function groupByWeek(slots: Slot[]): Week[] {
  const by = new Map<number, Slot[]>()
  for (const s of slots) by.set(s.week, [...(by.get(s.week) ?? []), s])
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([week, list]) => ({ week, slots: [...list].sort((a, b) => a.seq - b.seq || a.key.localeCompare(b.key)) }))
}

/** The request a calendar slot's Draft button files at once: the brand is the product, the angle the brief. */
export const draftBodyFromSlot = (s: Slot): { product: string; brief: string; slot: string; feature?: string } => ({
  product: brandOfSlot(s.key),
  brief: s.angle.trim(),
  slot: s.key,
  ...(s.feature ? { feature: s.feature } : {}),
})

/** Whether a slot can still be drafted (a queued or published one is done). */
export const canDraft = (s: Slot): boolean => s.state === "planned" || s.state === "drafted"

// ---- drafts -----------------------------------------------------------------------------------

/** Posts with a planned day first, soonest first; then the newest answer first. */
export const sortDrafts = (drafts: AnsweredDraft[]): AnsweredDraft[] =>
  [...drafts].sort((a, b) => {
    if (a.plannedFor && b.plannedFor) return a.plannedFor.localeCompare(b.plannedFor)
    if (a.plannedFor || b.plannedFor) return a.plannedFor ? -1 : 1
    return (b.answeredAt ?? b.createdAt).localeCompare(a.answeredAt ?? a.createdAt)
  })

/** Whether the brief is long enough to ask with, and short enough. */
export const briefOk = (brief: string): boolean => {
  const n = [...brief.trim()].length
  return n >= MIN_BRIEF && n <= MAX_BRIEF
}

/** Whether a polled draft has stopped waiting: answered, or it will never be. */
export const settled = (status: string | undefined): boolean => status !== undefined && status !== "pending"

/** The pending list after one more ask (the same id never twice). */
export const addPending = (list: PendingDraft[], p: PendingDraft): PendingDraft[] => (list.some((x) => x.id === p.id) ? list : [...list, p])
export const dropPending = (list: PendingDraft[], id: string): PendingDraft[] => list.filter((x) => x.id !== id)

// ---- media + channels -------------------------------------------------------------------------

/** Adds a url to the set, or removes it when it is there; the set never passes [`MAX_MEDIA`]. */
export function toggleMedia(set: string[], url: string, max = MAX_MEDIA): string[] {
  if (set.includes(url)) return set.filter((u) => u !== url)
  return set.length >= max ? set : [...set, url]
}

/** A set cut to the limit with no repeats. */
export const mediaSet = (urls: string[], max = MAX_MEDIA): string[] => [...new Set(urls)].slice(0, max)

export const isVideoUrl = (url: string): boolean => /\.(mp4|mov|webm|m4v)(\?|#|$)/i.test(url)

/** The channels a product can be sent on: wired, and wired for that product. */
export const channelsFor = (config: SocialConfig | null, product: string): Channel[] => (config?.channels ?? []).filter((c) => c.wired && c.products.includes(product))

export const toggleChannel = (selected: string[], id: string): string[] => (selected.includes(id) ? selected.filter((c) => c !== id) : [...selected, id])

/** The channels a waiting post starts with: the one wired channel when there is exactly one, else none (the person picks). */
export const defaultChannels = (available: Channel[]): string[] => (available.length === 1 ? [(available[0] as Channel).id] : [])

/** The product (brand) of an id, with its logo and Page name when kun sent them. */
export const productOf = (config: SocialConfig | null, id: string): Product | null => {
  const k = id.toLowerCase()
  return config?.products.find((p) => p.id === id) ?? config?.products.find((p) => p.id.toLowerCase() === k) ?? null
}

/** The channel a gear option names (`Facebook`, `X`): kun's ids are lowercase, the menu's values are display words. */
export const channelOf = (config: SocialConfig | null, value: string): Channel | null => {
  const k = value.toLowerCase()
  return config?.channels.find((c) => c.id.toLowerCase() === k) ?? null
}

/** The picture a brand's byline shows: the Page's avatar, else the logo; `invert` only for a bare mark (never for a real avatar). */
export function markOf(p: Product | null): { src: string | null; invert: boolean; name: string | null } {
  if (!p) return { src: null, invert: false, name: null }
  const src = p.avatar || p.logo || null
  return { src, invert: !p.avatar && !!p.logo && p.logoInvertsOnDark === true, name: p.pageName || null }
}

/** Why a waiting post cannot be sent yet, or null. */
export function postProblem(text: string, channels: string[]): "text" | "channels" | "long" | null {
  const n = [...text.trim()].length
  if (n === 0) return "text"
  if (n > MAX_TEXT) return "long"
  return channels.length === 0 ? "channels" : null
}

/** The body of kun's approve route for a waiting draft: always claims the draft by its id (a draft is never sent unclaimed). */
export function approveFor(item: Pick<QueueItem, "id" | "brand" | "mediaUrls">, text: string, channels: string[], scheduledFor?: string, media: string[] = item.mediaUrls): ApproveBody {
  const body: ApproveBody = { product: item.brand, text: text.trim(), channels, draftId: item.id, mode: scheduledFor ? "schedule" : "now" }
  if (media.length) body.mediaUrls = media
  if (scheduledFor) body.scheduledFor = scheduledFor
  return body
}

/** The body of kun's review route for a waiting draft. */
export function reviewFor(item: Pick<QueueItem, "brand" | "mediaUrls">, text: string, channels: string[], media: string[] = item.mediaUrls): PostBody {
  const body: PostBody = { product: item.brand, text: text.trim(), channels }
  if (media.length) body.mediaUrls = media
  return body
}

/** Whether a send reached some channels and not others: such a draft is spent, a retry would repost where it landed. */
export const partialSend = (results: { ok: boolean }[]): boolean => results.some((r) => r.ok) && results.some((r) => !r.ok)

/** A planned instant as a `datetime-local` value, in the person's own clock; "" when there is none or it has passed. */
export function plannedLocal(iso: string | null | undefined, now: number = Date.now()): string {
  const d = new Date(iso ?? "")
  if (!(d.getTime() > now)) return ""
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

/** A `datetime-local` value ("2026-12-08T09:30", the person's own clock) as an ISO instant; null when it is empty, not a date, or not in the future. */
export function scheduleIso(local: string, now: number = Date.now()): string | null {
  if (!local) return null
  const t = new Date(local).getTime()
  return Number.isFinite(t) && t > now ? new Date(t).toISOString() : null
}

// ---- queue + ledger ---------------------------------------------------------------------------

const time = (iso: string): number => {
  const t = new Date(iso).getTime()
  return Number.isFinite(t) ? t : 0
}

/** Newest first; a row with no date last. */
export const sortLedger = (rows: LedgerRow[]): LedgerRow[] => [...rows].sort((a, b) => (b.when ? time(b.when) : -1) - (a.when ? time(a.when) : -1))

/** The first `n` characters on one line, with an ellipsis when cut. */
export function excerpt(text: string, n = 80): string {
  const one = text.replace(/\s+/g, " ").trim()
  const chars = [...one]
  return chars.length > n ? `${chars.slice(0, n).join("")}…` : one
}

/** A date and time for a row ("8 Dec, 09:30"), in the person's clock and the app's language; "—" for none. */
export function whenText(iso: string | null | undefined, isAr: boolean): string {
  if (!iso) return "—"
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return "—"
  return d.toLocaleString(isAr ? "ar" : "en", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
}

/** A plan day ("2026-12-08") shown short; the string itself when it is not a date. */
export function dayText(date: string, isAr: boolean): string {
  const d = new Date(`${date}T00:00:00Z`)
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString(isAr ? "ar" : "en", { day: "numeric", month: "short", weekday: "short", timeZone: "UTC" }) : date
}

/** kun's reach text as it is ("120 / 340"); "—" for none or empty. */
export const reachText = (reach: string | null | undefined): string => (typeof reach === "string" && reach.trim() !== "" ? reach.trim() : "—")
