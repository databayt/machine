// social — the pure half: the view address, queue order, calendar weeks, the composer's rules and times (no React, no IPC, so node can test it).
import type { AnsweredDraft, ApproveBody, Channel, Composer, DraftForm, L, LedgerRow, PendingDraft, PostBody, QueuedVariant, Slot, SocialConfig } from "./types.ts"

/** The views of Social; each is a tab of the home page gear when Marketing is the selected department. */
export const SOCIAL_VIEWS = ["calendar", "draft", "media", "publish", "measure"] as const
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

/** What a slot's Draft button fills the Draft form with: the brand is the product, the angle the brief. */
export const formFromSlot = (s: Slot): DraftForm => ({ product: brandOfSlot(s.key), brief: s.angle, slot: s.key, feature: s.feature || null })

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

// ---- media + composer ------------------------------------------------------------------------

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

/** Selected channels that survive a change of product, in the order of the list. */
export const keepChannels = (selected: string[], available: Channel[]): string[] => available.map((c) => c.id).filter((id) => selected.includes(id))

export const toggleChannel = (selected: string[], id: string): string[] => (selected.includes(id) ? selected.filter((c) => c !== id) : [...selected, id])

/** The composer after "Use" on a draft: the chosen language's copy, the draft's media, the draft's brand when kun knows it. */
export function composerFromDraft(c: Composer, d: AnsweredDraft, lang: "ar" | "en", products: string[]): Composer {
  const product = products.includes(d.brand) ? d.brand : c.product
  return { ...c, product, text: lang === "ar" ? d.ar : d.en, media: mediaSet(d.mediaUrls ?? []), channels: product === c.product ? c.channels : [], draftId: d.id, when: plannedLocal(d.plannedFor) }
}

/** The composer after a calendar slot's Publish: the slot's brand, the draft's Arabic copy (else English), its media and its id. */
export function composerFromSlotDraft(c: Composer, slotKey: string, d: { id: string; ar?: string; en?: string; mediaUrls?: string[]; plannedFor?: string | null }, products: string[]): Composer {
  const brand = brandOfSlot(slotKey)
  const product = products.includes(brand) ? brand : c.product
  return { ...c, product, text: d.ar?.trim() ? d.ar : (d.en ?? ""), media: mediaSet(d.mediaUrls ?? []), channels: product === c.product ? c.channels : [], draftId: d.id, when: plannedLocal(d.plannedFor) }
}

/** The composer's change of text: emptying it completely lets go of the draft, so new copy never claims an old one. */
export const withText = (c: Composer, text: string): Composer => ({ ...c, text, draftId: text === "" ? null : c.draftId })

/** The composer's change of product: a different product lets go of the draft, and its text and media with it, so a draft's copy is never sent unclaimed. */
export const withProduct = (c: Composer, product: string, available: Channel[]): Composer => ({
  ...(product !== c.product && c.draftId ? clearedComposer(c) : c),
  product,
  channels: keepChannels(c.channels, available),
})

/** The composer with nothing in it: no text, no media, no draft (the product and channels stay). */
export const clearedComposer = (c: Composer): Composer => ({ ...c, text: "", media: [], draftId: null, when: "" })

/** Why the composer cannot be sent yet, or null. */
export function composerProblem(c: Composer): "text" | "channels" | "long" | null {
  const n = [...c.text.trim()].length
  if (n === 0) return "text"
  if (n > MAX_TEXT) return "long"
  return c.channels.length === 0 ? "channels" : null
}

/** The body kun's publish routes take. */
export function postBody(c: Composer, scheduledFor?: string): PostBody {
  const body: PostBody = { product: c.product, text: c.text.trim(), channels: c.channels }
  if (c.media.length) body.mediaUrls = c.media
  if (scheduledFor) body.scheduledFor = scheduledFor
  return body
}

/** The body of kun's approve route: the post plus the draft it claims and the mode. Call it only with a `draftId`. */
export function approveBody(c: Composer, scheduledFor?: string): ApproveBody {
  return { ...postBody(c, scheduledFor), draftId: c.draftId ?? "", mode: scheduledFor ? "schedule" : "now" }
}

/** Whether a send reached some channels and not others: the composer must clear, so a retry cannot repost where it landed. */
export const partialSend = (results: { ok: boolean }[]): boolean => results.some((r) => r.ok) && results.some((r) => !r.ok)

/** A planned instant as the schedule box's value, in the person's own clock; "" when there is none or it has passed. */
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

/** Scheduled first, soonest first; then published, newest first. */
export function sortQueue(v: QueuedVariant[]): QueuedVariant[] {
  const sched = v.filter((x) => x.kind === "scheduled").sort((a, b) => time(a.when) - time(b.when))
  const done = v.filter((x) => x.kind !== "scheduled").sort((a, b) => time(b.when) - time(a.when))
  return [...sched, ...done]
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
