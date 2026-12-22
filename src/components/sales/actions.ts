// sales — the TS face of mod.rs. IPC to the local Rust plugin; reads degrade to "nothing to show", actions reject with the message.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { LineChange } from "./line-pure"
import type { OpeningNote, OpeningSaved, Edited, Approved, ChatMessage, ChatRow, Company, CrmAdded, CrmChanged, CrmList, Draft, FundingState, LineState, Logged, Me, Opened, SalesState, TeamJobs } from "./types"

export const emptyState: SalesState = {
  today: { asOf: null, rows: [], due: [], byStep: {} },
  waves: [],
  metrics: { asOf: null, stages: [], velocity: [], variants: [], cash: null, bottlenecks: [], line: null },
  out: null,
}

/** The follow-up list, the waves and the funnel numbers; null outside the app or on any failure. */
export async function salesState(): Promise<SalesState | null> {
  if (!isTauri()) return null
  try {
    return await invoke<SalesState>("plugin:sales|sales_state")
  } catch {
    return null
  }
}

/** Grants or renews (true) or ends (false) the lease that keeps `sales://live` flowing; no payload. */
export async function salesWatch(on: boolean): Promise<void> {
  if (isTauri()) await invoke<void>("plugin:sales|sales_watch", { on })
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

/** Grants or renews (true) or ends (false) the lease that keeps `sales-funding://live` flowing; no payload. */
export async function salesFundingWatch(on: boolean): Promise<void> {
  if (isTauri()) await invoke<void>("plugin:sales|sales_funding_watch", { on })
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

// --- the CRM board and the team's jobs (kun's routes on every machine; the Rust side checks every argument again) ---

/** One board: the stages and at most 50 records of a repo and sub, or with `q` a search of the name over every stage. Rejects with the reason. */
export function crmList(repo: string, sub: string, q?: string): Promise<CrmList> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<CrmList>("plugin:sales|sales_crm_list", { repo, sub, q: q ?? null })
}

/** Adds a record. The same phone (`duplicate`) or a similar name (`similar`, passed with `confirm`) resolves with `ok: false` and its matches; the phone is sent and never read back. */
export function crmAdd(repo: string, sub: string, name: string, phone: string, city: string, confirm: boolean): Promise<CrmAdded> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<CrmAdded>("plugin:sales|sales_crm_add", { repo, sub, name, phone: phone || null, city: city || null, confirm })
}

/** The one thing a record update changes. */
export type CrmChange = { stage: string } | { ownerId: string } | { phone: string }

/** Changes one thing. `ok: false` with reason `confirm` (and its why) or `use_paid` resolves as an answer; only a failure rejects. */
export function crmUpdate(repo: string, sub: string, id: string, change: CrmChange, confirm = false): Promise<CrmChanged> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  const c = change as { stage?: string; ownerId?: string; phone?: string }
  return invoke<CrmChanged>("plugin:sales|sales_crm_update", { repo, sub, id, stage: c.stage ?? null, ownerId: c.ownerId ?? null, phone: c.phone ?? null, confirm })
}

export function crmNote(repo: string, sub: string, id: string, note: string): Promise<void> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<void>("plugin:sales|sales_crm_note", { repo, sub, id, note })
}

/** Opens WhatsApp for a record; the number is read at this click and never returns here. */
export function crmWhatsapp(repo: string, sub: string, id: string): Promise<void> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<void>("plugin:sales|sales_crm_whatsapp", { repo, sub, id })
}

/** Grants or renews (true) or ends (false) the lease on one board (no search): its event is `liveKey("sales-crm", repo, sub)://live`. */
export async function crmWatch(on: boolean, repo: string, sub: string): Promise<void> {
  if (isTauri()) await invoke<void>("plugin:sales|sales_crm_watch", { on, repo, sub })
}

/** The team's jobs as the Mac pushed them, with the requests still waiting for it; null outside the app or on a failure. */
export async function teamJobsList(): Promise<TeamJobs | null> {
  if (!isTauri()) return null
  try {
    return await invoke<TeamJobs>("plugin:sales|sales_jobs_list")
  } catch {
    return null
  }
}

/** Grants or renews (true) or ends (false) the lease that keeps `sales-jobs://live` flowing; no payload. */
export async function teamJobsWatch(on: boolean): Promise<void> {
  if (isTauri()) await invoke<void>("plugin:sales|sales_jobs_watch", { on })
}

/** Asks the Mac to run, pause or resume a job. `ok: false` with reason `confirm` resolves as an answer. */
export function teamJobsAsk(key: string, verb: "run" | "pause" | "resume", confirm = false): Promise<CrmChanged> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<CrmChanged>("plugin:sales|sales_jobs_ask", { key, verb, confirm })
}

// --- the Mkan tabs (Sales > Mkan: funnel, viewings, brokers) ---

/** Grants or renews (true) or ends (false) the lease on one Mkan feed: its event is `liveKey("sales-mkan", view)://live`. */
export async function mkanWatch(on: boolean, view: "funnel" | "viewings" | "brokers"): Promise<void> {
  if (isTauri()) await invoke<void>("plugin:sales|sales_mkan_watch", { on, view })
}

/** One Mkan feed as kun passes it on (masked at the source); rejects with the reason, resolves with the raw JSON for mkan-pure's readers. */
export function mkanFeed(view: "funnel" | "viewings" | "brokers"): Promise<unknown> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<unknown>("plugin:sales|sales_mkan", { view })
}

// --- the outreach line and its chats (kun's routes; the line's secret stays on kun) ---

/** The line now; rejects with the reason (the line is not set up, kun refused). */
export function lineState(): Promise<LineState> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<LineState>("plugin:sales|sales_line")
}

/** One control of the line; the page has already asked for a yes. Resolves with the line as it is after. */
export function lineAct(change: LineChange): Promise<LineState> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  const c = change as { action: string; wave?: string; cap?: number }
  return invoke<LineState>("plugin:sales|sales_line_act", { action: c.action, wave: c.wave ?? null, cap: c.cap ?? null })
}

/** Grants or renews (true) or ends (false) the lease that keeps `sales-line://live` flowing; no payload. */
export async function lineWatch(on: boolean): Promise<void> {
  if (isTauri()) await invoke<void>("plugin:sales|sales_line_watch", { on })
}

/** The live chats; rejects with the reason. */
export function chatsList(): Promise<ChatRow[]> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<ChatRow[]>("plugin:sales|sales_chats")
}

/** Grants or renews (true) or ends (false) the lease that keeps `sales-chats://live` flowing; no payload. */
export async function chatsWatch(on: boolean): Promise<void> {
  if (isTauri()) await invoke<void>("plugin:sales|sales_chats_watch", { on })
}

/** One chat's messages, oldest first, read when it is opened. */
export function chatMessages(companyId: string): Promise<ChatMessage[]> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<ChatMessage[]>("plugin:sales|sales_chat_messages", { companyId })
}

/** Takes a chat over or gives it back; the page has already asked for a yes. */
export function chatAct(companyId: string, action: "takeover" | "giveback"): Promise<void> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<void>("plugin:sales|sales_chat_act", { companyId, action })
}

/** New words for a queued message, blanks and all; rejects with the reason. Only the Mac that sends can do it. */
export function editMessage(variantId: string, body: string): Promise<Edited> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<Edited>("plugin:sales|sales_edit_message", { variantId, body })
}

/** A school's personal line and its country's price; `available: false` while kun has no such route. */
export function openingNote(companyId: string): Promise<OpeningNote> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<OpeningNote>("plugin:sales|sales_opening", { companyId })
}

/** Writes that line ("" clears it); rejects with the reason, resolves `locked` when the first message already left. */
export function saveOpening(companyId: string, line: string): Promise<OpeningSaved> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<OpeningSaved>("plugin:sales|sales_opening_save", { companyId, line })
}
