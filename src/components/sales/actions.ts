// sales — the TS face of rust.rs. IPC to the local Rust plugin; reads degrade to "nothing to show", actions reject with the message.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { Approved, Company, SalesState } from "./types"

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

/** The names of these companies, read from the CRM now (nothing is stored); empty on any failure. */
export async function salesNames(ids: string[]): Promise<Company[]> {
  if (!isTauri() || ids.length === 0) return []
  try {
    return await invoke<Company[]>("plugin:sales|sales_names", { ids })
  } catch {
    return []
  }
}

/** The open companies, read from the CRM now; rejects with the reason when it cannot. */
export function salesPipeline(): Promise<Company[]> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<Company[]>("plugin:sales|sales_pipeline")
}

/** Finds the company's phone in the CRM at this click and opens WhatsApp; the number never reaches the screen. */
export function openWhatsapp(companyId: string): Promise<void> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<void>("plugin:sales|sales_open_whatsapp", { companyId })
}

/** Approves a wave as this machine's login; resolves with what the script printed. */
export function approveWave(wave: string): Promise<Approved> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<Approved>("plugin:sales|sales_approve", { wave })
}
