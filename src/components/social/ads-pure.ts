// social — the ads' pure half: the budget's bounds and steps, the chip's words, money and counts as text, the order of the list (no React, no IPC, so node can test it).
import { isVideoUrl } from "./pure.ts"
import type { AdLimits, AdRow, AdState, QueueAd, QueueItem } from "./types.ts"

/** kun's bounds until its answer says otherwise (an older kun sends no limits). */
export const DEFAULT_LIMITS: AdLimits = { minDailyDollars: 1, maxTotalDollars: 50, maxDays: 30 }
/** A new ad starts at $2 a day for 3 days. */
export const DEFAULT_ADS_DAILY = 2
export const DEFAULT_ADS_DAYS = 3
export const defaultBudget = (limits: AdLimits = DEFAULT_LIMITS): { dollars: number; days: number } =>
  fit(DEFAULT_ADS_DAILY * DEFAULT_ADS_DAYS, DEFAULT_ADS_DAYS, limits)

export type Budget = { dollars: number; days: number }
export type BudgetProblem = "whole" | "days" | "max" | "daily"

/** Why a budget cannot be sent, or null: whole dollars, days 1..max, at least the minimum a day, at most the total. */
export function budgetProblem(dollars: number, days: number, limits: AdLimits = DEFAULT_LIMITS): BudgetProblem | null {
  if (!Number.isInteger(dollars) || !Number.isInteger(days)) return "whole"
  if (days < 1 || days > limits.maxDays) return "days"
  if (dollars > limits.maxTotalDollars) return "max"
  if (dollars < days * limits.minDailyDollars) return "daily"
  return null
}

/** A budget brought inside the bounds (days first, then the dollars the days need, then the total's cap). */
export function fit(dollars: number, days: number, limits: AdLimits = DEFAULT_LIMITS): Budget {
  const d = Math.min(limits.maxDays, Math.max(1, Math.round(Number.isFinite(days) ? days : 1)))
  const floor = d * limits.minDailyDollars
  const cap = Math.max(floor, limits.maxTotalDollars)
  const $ = Math.min(cap, Math.max(floor, Math.round(Number.isFinite(dollars) ? dollars : floor)))
  return { dollars: Math.min($, limits.maxTotalDollars), days: Math.min(d, Math.floor(limits.maxTotalDollars / limits.minDailyDollars), limits.maxDays) }
}

/** One step of the dollars (−1 or +1), kept inside the bounds. */
export const stepDollars = (b: Budget, by: 1 | -1, limits: AdLimits = DEFAULT_LIMITS): Budget => ({ ...b, dollars: Math.min(limits.maxTotalDollars, Math.max(b.days * limits.minDailyDollars, b.dollars + by)) })

/** One step of the days; more days lift the dollars to what they need, fewer keep the dollars. */
export function stepDays(b: Budget, by: 1 | -1, limits: AdLimits = DEFAULT_LIMITS): Budget {
  const days = Math.min(limits.maxDays, Math.max(1, b.days + by), Math.floor(limits.maxTotalDollars / limits.minDailyDollars))
  return { days, dollars: Math.min(limits.maxTotalDollars, Math.max(b.dollars, days * limits.minDailyDollars)) }
}

export const canStepDollars = (b: Budget, by: 1 | -1, limits: AdLimits = DEFAULT_LIMITS): boolean => stepDollars(b, by, limits).dollars !== b.dollars
export const canStepDays = (b: Budget, by: 1 | -1, limits: AdLimits = DEFAULT_LIMITS): boolean => stepDays(b, by, limits).days !== b.days

/** Whether two budgets are the same (Save is idle then). */
export const sameBudget = (a: Budget, b: Budget): boolean => a.dollars === b.dollars && a.days === b.days

/** Dollars as text: whole when whole, else two places; never a stray decimal from a float. */
export function money(n: number | null | undefined): string {
  if (typeof n !== "number" || !Number.isFinite(n)) return "—"
  const r = Math.round(n * 100) / 100
  return `$${Number.isInteger(r) ? r : r.toFixed(2)}`
}

/** A count as text, grouped; "—" when kun has none yet. */
export const count = (n: number | null | undefined): string => (typeof n === "number" && Number.isFinite(n) ? new Intl.NumberFormat("en").format(Math.round(n)) : "—")

/** The queue chip's words: `AD $6`. */
export const adChipLabel = (ad: Pick<QueueAd, "dollars">): string => `AD ${money(ad.dollars)}`

/** The chip shows for any ad that is not over; a paused one is dimmed. */
export const adChipShown = (ad: QueueAd | null | undefined): ad is QueueAd => !!ad && ad.state !== "ended"
export const adChipDim = (ad: Pick<QueueAd, "state">): boolean => ad.state === "paused"

/** Only an active or paused ad can be switched; a planned one waits for its post. */
export const canSwitch = (state: AdState): boolean => state === "active" || state === "paused"
/** Whether "Add ad" is offered: the post may carry one and has none running or waiting (kun replaces an ended or failed ad). */
export const canAddAd = (x: Pick<QueueItem, "ad" | "adEligible">): boolean => x.adEligible === true && (!x.ad || x.ad.state === "ended" || x.ad.state === "failed")
export type AdBlock = "video" | "channel" | "schedule" | "failed" | "sending"
/** Why a post cannot take an ad (kun boosts a Facebook video that is scheduled, paused or published); null when it can, or has one. */
export function adBlock(x: Pick<QueueItem, "ad" | "adEligible" | "state" | "channel" | "mediaUrls">): AdBlock | null {
  if (x.adEligible || (x.ad && x.ad.state !== "ended")) return null
  if (!x.mediaUrls.some(isVideoUrl)) return "video"
  if (x.state === "waiting") return "schedule"
  if (x.channel !== "facebook") return "channel"
  return x.state === "failed" ? "failed" : "sending"
}
/** A published post's ad starts, and spends, as soon as it is added; any other post's ad waits for the post. */
export const startsNow = (x: Pick<QueueItem, "state">): boolean => x.state === "published"
/** An ad that is over or failed keeps its numbers and can be removed, not changed. */
export const canEditBudget = (state: AdState): boolean => state === "planned" || state === "active" || state === "paused"

const ORDER: Record<AdState, number> = { active: 0, paused: 1, planned: 2, failed: 3, ended: 4 }
const time = (iso: string | null): number => {
  const t = new Date(iso ?? "").getTime()
  return Number.isFinite(t) ? t : 0
}
/** Live ads first, then the ones waiting, then failed and ended; newest start first within a state. */
export const sortAds = (ads: AdRow[]): AdRow[] => [...ads].sort((a, b) => ORDER[a.state] - ORDER[b.state] || time(b.startAt) - time(a.startAt) || a.id.localeCompare(b.id))

export const stateTone = (s: AdState): "muted" | "ok" | "run" | "fail" => (s === "active" ? "ok" : s === "paused" || s === "planned" ? "run" : s === "failed" ? "fail" : "muted")

/** The bounds from kun's answer, with the defaults for anything missing. */
export const limitsOf = (l: Partial<AdLimits> | null | undefined): AdLimits => ({
  minDailyDollars: typeof l?.minDailyDollars === "number" && l.minDailyDollars > 0 ? l.minDailyDollars : DEFAULT_LIMITS.minDailyDollars,
  maxTotalDollars: typeof l?.maxTotalDollars === "number" && l.maxTotalDollars > 0 ? l.maxTotalDollars : DEFAULT_LIMITS.maxTotalDollars,
  maxDays: typeof l?.maxDays === "number" && l.maxDays > 0 ? l.maxDays : DEFAULT_LIMITS.maxDays,
})
