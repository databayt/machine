// social — the shapes of kun's /api/machine/social/* answers (hand-written: Rust passes the JSON through untouched).

export type L = { en: string; ar: string }

/** `logo`, `avatar`, `logoInvertsOnDark` and `pageName` come from a newer kun and may be absent. */
export type Product = { id: string; label: L; logo?: string | null; avatar?: string | null; logoInvertsOnDark?: boolean; pageName?: string | null }
export type Channel = { id: string; label: L; wired: boolean; /** The products wired on this channel. */ products: string[] }
export type SocialConfig = { products: Product[]; channels: Channel[] }

export type SlotState = "planned" | "drafted" | "queued" | "published"
export type Slot = {
  /** `<brand>#NNN` */
  key: string
  seq: number
  week: number
  slot: number
  /** YYYY-MM-DD */
  date: string
  theme: string
  kind: string
  pillar: string
  feature: string
  persona: string
  angle: string
  slotGuide: string
  state: SlotState
  draftId?: string
}

export type AnsweredDraft = {
  id: string
  brand: string
  brief: string
  ar: string
  en: string
  mediaUrls: string[]
  requestedBy: string | null
  turn: number
  instruction: string | null
  createdAt: string
  answeredAt: string | null
  slot: string | null
  feature: string | null
  /** The instant a content pack planned the post for; absent from an older kun. */
  plannedFor?: string | null
}

export type DraftStatus = "pending" | "answered" | "failed" | "consumed" | "dismissed" | "superseded"
export type DraftRead = { status?: DraftStatus; ar?: string; en?: string; note?: string; mediaUrls?: string[]; turn?: number; pendingAhead?: number }

/** A draft this person asked for that has no answer yet (kept across tabs while the app is open). */
export type PendingDraft = { id: string; product: string; brief: string; turn: number; /** The calendar slot it was asked for. */ slot?: string }

export type BrandMedia = { id: string; title: string; url: string; type: string; feature: string | null }

export type VariantKind = "scheduled" | "paused" | "sending" | "published" | "failed"
/** `error`, `url` and `locked` come from `?all=1`; an older kun omits them (and the sending and failed kinds). */
export type QueuedVariant = { id: string; kind: VariantKind; brand: string; channel: string; text: string; mediaUrls: string[]; when: string; error?: string | null; url?: string | null; locked?: boolean; /** The post's paid ad, when it has one (a newer kun). */ ad?: QueueAd | null; /** Whether the post may carry an ad (it has a video); absent from an older kun. */ adEligible?: boolean }

/** The state of a paid ad. */
export type AdState = "planned" | "active" | "paused" | "ended" | "failed"
/** The short ad a queue row carries. */
export type QueueAd = { id: string; state: AdState; dollars: number; days: number; spent: number }
/** One row of the Ads tab. Every number but the budget may be null (kun has not read it yet). */
export type AdRow = {
  id: string
  variantId: string
  brand: string
  text: string
  mediaUrls: string[]
  state: AdState
  dollars: number
  days: number
  countries: string[]
  /** Dollars spent so far. */
  spent: number
  reach: number | null
  plays: number | null
  startAt: string | null
  endAt: string | null
  error: string | null
  url: string | null
}
/** kun's bounds for an ad. */
export type AdLimits = { minDailyDollars: number; maxTotalDollars: number; maxDays: number }
/** One change to an ad, as kun's `ads` route takes it. */
export type AdOp =
  | { op: "add"; variantId: string; dollars: number; days: number }
  | { op: "enable"; id: string }
  | { op: "disable"; id: string }
  | { op: "budget"; id: string; dollars: number; days: number }
  | { op: "remove"; id: string }
export type AdsRead = { ads: AdRow[]; limits: AdLimits }

/** What a post in the queue is, once the drafts and the variants are one list. */
export type QueueState = "waiting" | VariantKind
/** One post of the queue: a waiting draft or a variant. `key` is unique across both. */
export type QueueItem = {
  key: string
  source: "draft" | "variant"
  id: string
  state: QueueState
  brand: string
  /** A draft has no channel yet. */
  channel: string | null
  text: string
  /** The language of a draft's text. */
  lang: "ar" | "en" | null
  mediaUrls: string[]
  /** The planned or scheduled or sent instant (ISO), when there is one. */
  when: string | null
  error: string | null
  url: string | null
  locked: boolean
  draft: AnsweredDraft | null
  /** The post's paid ad, when it has one. */
  ad?: QueueAd | null
  /** Whether the post may carry an ad. */
  adEligible?: boolean
}

/** One post's change of time, as kun's `move` takes it: `from` is the time it was read at (stale ones are refused). */
export type QueueMove = { kind: "scheduled" | "draft"; id: string; from: string | null; at: string }
export type QueueOp =
  | { op: "move"; items: QueueMove[] }
  | { op: "edit"; kind: "scheduled" | "draft"; id: string; text: string; lang?: "ar" | "en"; /** Scheduled or paused posts only: replaces the post's media. */ mediaUrls?: string[] }
  | { op: "pause"; id: string }
  | { op: "resume"; id: string }
  | { op: "date"; id: string; at: string }
  | { op: "unschedule"; id: string }
  | { op: "remove"; id: string }

export type ChannelOutcome = { channel: string; ok: boolean; error?: string; externalId?: string }
export type PostResult = { ok: boolean; error?: string; results?: ChannelOutcome[] }
export type ScheduleResult = { ok: boolean; count?: number; at?: string; results?: ChannelOutcome[] }
export type ReviewResult = { ok: boolean; via?: string; links?: { channel: string; url: string }[]; delivered?: boolean; deliveryError?: string }

export type LedgerRow = { id: string; brand: string; channel: string; text: string; status: string; when: string | null; /** kun's text: "120 / 340" (reach / views) or "—". */ reach: string | null }

export type ApproveBody = PostBody & { draftId: string; mode: "now" | "schedule" }
export type DismissReason = "hook" | "two-posts" | "untrue" | "register" | "cta" | "length" | "other"
export type ApproveResult = { ok: boolean; error?: string; results?: ChannelOutcome[]; count?: number; at?: string }

export type PostBody = { product: string; text: string; channels: string[]; mediaUrls?: string[]; scheduledFor?: string }
