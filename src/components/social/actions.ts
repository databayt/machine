// social — the TS face of mod.rs. IPC to the local Rust plugin, which asks kun; every call rejects with the reason in words.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { AdOp, AdsRead, AnsweredDraft, ApproveBody, ApproveResult, DismissReason, BrandMedia, DraftRead, LedgerRow, PostBody, PostResult, QueueOp, QueuedVariant, ReviewResult, ScheduleResult, SocialConfig, Slot } from "./types"

const NOT_IN_APP = "not in the machine app"

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri()) throw new Error(NOT_IN_APP)
  try {
    return await invoke<T>(`plugin:social|${cmd}`, args)
  } catch (e) {
    throw e instanceof Error ? e : new Error(String(e))
  }
}

export const socialConfig = () => call<{ products?: SocialConfig["products"]; channels?: SocialConfig["channels"] }>("social_config")
export const socialCalendar = async (brand?: string): Promise<Slot[]> => (await call<{ slots?: Slot[] }>("social_calendar", { brand: brand ?? null })).slots ?? []
export const socialDrafts = async (): Promise<AnsweredDraft[]> => (await call<{ drafts?: AnsweredDraft[] }>("social_drafts")).drafts ?? []
export const socialDraftRead = (id: string) => call<DraftRead>("social_draft_read", { id })
export const socialDraftRequest = (body: { product: string; brief: string; mediaUrls?: string[]; slot?: string; feature?: string }) => call<{ id?: string }>("social_draft_request", { body })
export const socialDraftRefine = (body: { parentId: string; instruction: string }) => call<{ id?: string }>("social_draft_refine", { body })
export const socialMedia = async (brand: string, feature?: string): Promise<BrandMedia[]> => (await call<{ media?: BrandMedia[] }>("social_media", { brand, feature: feature ?? null })).media ?? []
/** Every variant, sending and failed ones too (`?all=1`); an older kun answers the scheduled and published ones only. */
export const socialQueue = async (): Promise<QueuedVariant[]> => (await call<{ variants?: QueuedVariant[] }>("social_queue", { all: true })).variants ?? []
/** The Queue's two reads as one value, the shape `social-queue://live` carries (the raw answers of `social_drafts` and `social_queue`). */
export type QueueLive = { drafts: { drafts?: AnsweredDraft[] }; queue: { variants?: QueuedVariant[] } }
/** Grants or renews (true) or ends (false) the lease that keeps `social-queue://live` flowing; no payload. */
export async function socialQueueWatch(on: boolean): Promise<void> {
  if (isTauri()) await invoke<void>("plugin:social|social_queue_watch", { on })
}
/** One change to the queue: move (dates stay, posts move), edit the text, unschedule, remove. Rejects with kun's sentence. */
export const socialQueueOp = (body: QueueOp) => call<{ ok: boolean }>("social_queue_op", { body })
export const socialPublish = (body: PostBody) => call<PostResult>("social_publish", { body })
export const socialSchedule = (body: PostBody) => call<ScheduleResult>("social_schedule", { body })
export const socialReview = (body: PostBody) => call<ReviewResult>("social_review", { body })
export const socialMeasure = async (): Promise<LedgerRow[]> => (await call<{ rows?: LedgerRow[] }>("social_measure")).rows ?? []
export const socialApprove = (body: ApproveBody) => call<ApproveResult>("social_approve", { body })
export const socialDismiss = (body: { draftId: string; reason?: DismissReason; note?: string }) => call<{ ok: boolean }>("social_dismiss", { body })
/** Every paid ad with its numbers and kun's limits; an older kun has no route and says so. */
export const socialAds = async (brand?: string): Promise<AdsRead> => {
  const r = await call<{ ads?: AdsRead["ads"]; limits?: AdsRead["limits"] }>("social_ads", { brand: brand ?? null })
  return { ads: r.ads ?? [], limits: r.limits ?? { minDailyDollars: 1, maxTotalDollars: 50, maxDays: 30 } }
}
/** One change to an ad: add, enable, disable, budget, remove. Rejects with kun's sentence. */
export const socialAdsOp = (body: AdOp) => call<{ ok: boolean }>("social_ads_op", { body })
