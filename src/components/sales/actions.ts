// sales — the TS face of rust.rs. IPC to the local Rust plugin; reads degrade to "nothing to show", actions reject with the message.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { Approved, Company, Draft, FundingState, Logged, Me, Opened, SalesState } from "./types"

export const emptyState: SalesState = {
  today: { asOf: null, rows: [] },
  wave: null,
  metrics: { asOf: null, stages: [], velocity: [], variants: [], cash: null, bottlenecks: [] },
}

/** Today, the newest wave and the funnel numbers; null outside the app or on any failure. */
export async function salesState(): Promise<SalesState | null> {
  if (!isTauri()) return null
  try {
    return await invoke<SalesState>("plugin:sales|sales_state")
  } catch {
    return null
  }
}

/** The signed-in login and whether this is a teammate's laptop; null outside the app or on any failure. */
export async function salesMe(): Promise<Me | null> {
  if (!isTauri()) return null
  try {
    return await invoke<Me>("plugin:sales|sales_me")
  } catch {
    return null
  }
}

/** The names of these companies, read from the CRM now (nothing is stored); rejects with the reason, so the view can say it. */
export async function salesNames(ids: string[]): Promise<Company[]> {
  if (!isTauri() || ids.length === 0) return []
  return invoke<Company[]>("plugin:sales|sales_names", { ids })
}

/** The open companies, read from the CRM now; rejects with the reason when it cannot. */
export function salesPipeline(): Promise<Company[]> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<Company[]>("plugin:sales|sales_pipeline")
}

/** Renders the school's wave message, finds its phone in the CRM at this click and opens WhatsApp (with the text when approved); the number never reaches the screen. */
export function openWhatsapp(companyId: string): Promise<Opened> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<Opened>("plugin:sales|sales_open_whatsapp", { companyId })
}

/** Records one touch (sent, replied, paid or a note) as this machine's login; rejects with the script's reason. */
export function logTouch(companyId: string, kind: "sent" | "replied" | "paid" | "note", extra: { note?: string; wave?: string; touch?: number | null } = {}): Promise<Logged> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<Logged>("plugin:sales|sales_log", { companyId, kind, note: extra.note ?? null, wave: extra.wave ?? null, touch: extra.touch ?? null })
}

/** The newest saved draft for a school, read-only; null when there is none. */
export function salesDraft(companyId: string): Promise<Draft | null> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<Draft | null>("plugin:sales|sales_draft", { companyId })
}

/** Approves a wave as this machine's login; resolves with what the script printed. */
export function approveWave(wave: string): Promise<Approved> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<Approved>("plugin:sales|sales_approve", { wave })
}

/** The funding board (Twenty directly on the owner's Mac, kun on a teammate's); rejects with the reason. */
export function salesFunding(): Promise<FundingState> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<FundingState>("plugin:sales|sales_funding")
}

/** Moves one program to a status; the Rust side refuses any status outside the six. */
export function setFundingStatus(id: string, status: string, note?: string): Promise<void> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<void>("plugin:sales|sales_funding_status", { id, status, note: note ?? null })
}

/** Opens a program's web link in the system browser (the same path WhatsApp uses). */
export function openUrl(url: string): Promise<void> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<void>("plugin:sales|sales_open_url", { url })
}
