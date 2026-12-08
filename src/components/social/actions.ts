// social — the TS face of rust.rs. IPC to the local Rust plugin, which asks kun; every call rejects with the reason in words.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { AnsweredDraft, ApproveBody, ApproveResult, DismissReason, BrandMedia, DraftRead, LedgerRow, PostBody, PostResult, QueuedVariant, ReviewResult, ScheduleResult, SocialConfig, Slot } from "./types"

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
export const socialQueue = async (): Promise<QueuedVariant[]> => (await call<{ variants?: QueuedVariant[] }>("social_queue")).variants ?? []
export const socialPublish = (body: PostBody) => call<PostResult>("social_publish", { body })
export const socialSchedule = (body: PostBody) => call<ScheduleResult>("social_schedule", { body })
export const socialReview = (body: PostBody) => call<ReviewResult>("social_review", { body })
export const socialMeasure = async (): Promise<LedgerRow[]> => (await call<{ rows?: LedgerRow[] }>("social_measure")).rows ?? []
export const socialApprove = (body: ApproveBody) => call<ApproveResult>("social_approve", { body })
export const socialDismiss = (body: { draftId: string; reason?: DismissReason; note?: string }) => call<{ ok: boolean }>("social_dismiss", { body })
