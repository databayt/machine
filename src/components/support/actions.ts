// support — the TS face of mod.rs. IPC to the local Rust plugin; reads degrade to "nothing to show", actions reject with the message.
import { invoke, isTauri } from "@tauri-apps/api/core"

import { forget, shared } from "@/lib/once"

import type { Closer, Mark } from "./view"
import type { Approval, Attachment, AutoStatus, Channel, FixApplied, FixDry, FixView, Gap, GuideSlug, HelpGuide, HelpVideo, Outcome, Report, Rollup, Scorecard, SendPreview, SupportState, TraceLine, WaChat } from "./types"

export const emptyState: SupportState = {
  cases: { updated: null, cases: [] },
  toMark: [],
  bench: { updated: null, stages: [] },
  kb: { date: null, entries: [] },
  runs: [],
  health: { whatsapp: null, inbox: null },
  groups: { enabled: false, available: false, status: "unknown", lastReadAt: null, notice: null },
  sends: [],
}

/** The cases, bench, today's knowledge and each job's last run; null outside the app or on any failure. */
export async function supportState(): Promise<SupportState | null> {
  if (!isTauri()) return null
  try {
    return await shared("support:state", 1_000, () => invoke<SupportState>("plugin:support|support_state"))
  } catch {
    return null
  }
}

/** Grants or renews (true) or ends (false) the lease that keeps `support://live` flowing; no payload. */
export async function supportWatch(on: boolean): Promise<void> {
  if (isTauri()) await invoke<void>("plugin:support|support_watch", { on })
}

/** A command that answers with what the trial loop said, read in Rust: close, mark, knowledge draft. */
function outcome(cmd: string, args: Record<string, unknown>): Promise<Outcome> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<Outcome>("plugin:support|" + cmd, args).finally(() => forget("support:"))
}

function call(cmd: string, args?: Record<string, unknown>): Promise<string> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  // Any support command may change what `support_state` reads: the next read goes to rust.
  return invoke<string>("plugin:support|" + cmd, args).finally(() => forget("support:"))
}

/** A typed command: rejects with one fixed error word (see `errorWord`), and the next state read goes to rust. */
function typed<R>(cmd: string, args?: Record<string, unknown>): Promise<R> {
  if (!isTauri()) return Promise.reject(new Error("failed"))
  return invoke<R>("plugin:support|" + cmd, args).finally(() => forget("support:"))
}

/** What `loop.mjs status` prints. */
export const loopStatus = () => call("support_status")
/** Turns "read the school groups" on or off; on reads at once instead of waiting for the next five minutes. */
export const setReadGroups = (on: boolean) => call("support_groups_set", { on }).then(() => undefined)
/** Opens System Settings at Privacy & Security → Full Disk Access (macOS). */
export const openFullDiskAccess = () => call("support_open_access").then(() => undefined)
/** Pins a stage to a lane, or `clear` to let the bench decide again. */
export const pinStage = (stage: string, lane: string) => call("support_pin", { stage, lane })
/** Asks the loop for the exact send command and marks the case; resolves with the command text. Sends nothing. */
export const requestSend = (caseId: string) => call("support_send", { caseId })
/** Retires a knowledge entry. */
export const retireEntry = (id: string) => call("support_kb_retire", { id })
/** Runs a support job through the supervisor wrapper; resolves with its output. */
export const runJob = (job: string) => call("support_run", { job })
/** A draft's text (only under ~/.cache/support). */
export const readDraft = (path: string) => call("support_draft", { path })
/** What the Mac read from a case's media (Markdown); null when there is no reading yet, outside the app or on any failure. */
export async function readReading(caseId: string): Promise<string | null> {
  if (!isTauri()) return null
  try {
    return await invoke<string | null>("plugin:support|support_reading", { caseId })
  } catch {
    return null
  }
}
/** The English formula the classifier wrote for a case (Markdown); null when there is none, outside the app or on any failure. */
export async function readFormula(caseId: string): Promise<string | null> {
  if (!isTauri()) return null
  try {
    return await invoke<string | null>("plugin:support|support_formula", { caseId })
  } catch {
    return null
  }
}
/** Opens a draft in the default editor. */
export const editDraft = (path: string) => call("support_edit", { path }).then(() => undefined)
/** Opens a databayt GitHub link in the browser. */
export const openIssue = (url: string) => call("support_open_issue", { url }).then(() => undefined)

export const emptyScorecard: Scorecard = { updated: null, baseline: { medianFirstReplyMin: null, p90FirstReplyMin: null }, weeks: [], gate: null }

/** Pulls the support issues from GitHub into the cases file (needs gh, never WhatsApp). */
export const pullCases = () => call("support_pull").then(() => undefined)
/** Records who closed a case; resolves with what the loop answered (`posted` is true once it reached the issue). */
export const closeCase = (caseId: string, by: Closer, note?: string) => outcome("support_close", { caseId, by, note: note ?? null })
/** Abdout's quality mark on a closed case. */
export const markCase = (caseId: string, mark: Mark) => outcome("support_mark", { caseId, mark })
/** A knowledge entry for the loop to scrub into a draft; a refusal comes back as `ok: false` with its reason. */
export const draftKnowledge = (caseId: string, e: { symptom: string; keywords: string[]; answerAr: string; answerEn: string; guideSlug: string }): Promise<Outcome> =>
  outcome("support_kb_draft", { caseId, ...e })
/** The guide slugs to pick from (none when hogwarts is not on this computer). */
export async function guideSlugs(): Promise<GuideSlug[]> {
  if (!isTauri()) return []
  try {
    return await invoke<GuideSlug[]>("plugin:support|support_guide_slugs")
  } catch {
    return []
  }
}
/** The scorecard on disk; empty outside the app, before the first compute, or on any failure. */
/** This Mac's WhatsApp chats (most recent first) for the + → WhatsApp picker; empty outside the app. */
export async function waChats(): Promise<WaChat[]> {
  if (!isTauri()) return []
  return invoke<WaChat[]>("plugin:support|support_wa_chats")
}

export async function scorecard(): Promise<Scorecard> {
  if (!isTauri()) return emptyScorecard
  try {
    return await invoke<Scorecard>("plugin:support|support_scorecard")
  } catch {
    return emptyScorecard
  }
}
/** Has the loop compute the scorecard, then reads it. */
export const computeScorecard = () => {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<Scorecard>("plugin:support|support_scorecard_compute")
}

/** The exact text a WhatsApp case would send, the chat it goes to and whether the Mac could send it now. Sends nothing. */
export const previewSend = (caseId: string) => typed<SendPreview>("support_send_preview", { caseId })
/** A person's yes to exactly the previewed text (its hash); the reply goes out once the Mac is free. */
export const approveSend = (caseId: string, hash: string) => typed<Approval>("support_send_approve", { caseId, hash })
/** Takes an approval back. */
export const cancelSend = (caseId: string) => typed<null>("support_send_cancel", { caseId }).then(() => undefined)
/** A person looked at the group after an unknown send. */
export const clearUnknownSend = (caseId: string) => typed<null>("support_send_clear", { caseId }).then(() => undefined)
/** The fix the loop proposed for a case (names looked up on this Mac); null when there is none, outside the app or on any failure. */
export async function fixProposal(caseId: string): Promise<FixView | null> {
  if (!isTauri()) return null
  try {
    return await invoke<FixView | null>("plugin:support|support_fix_proposal", { caseId })
  } catch {
    return null
  }
}
/** The dry run of that fix: only reads, and says what would change. */
export const fixDry = (caseId: string) => typed<FixDry>("support_fix_dry", { caseId })
/** Applies the fix, bound to the hash of the dry run the person saw. */
export const fixApply = (caseId: string, hash: string) => typed<FixApplied>("support_fix_apply", { caseId, hash })

/** A read-only list from the Rust side; empty outside the app or on any failure (a door that cannot be read is just empty). */
async function list<R>(cmd: string): Promise<R[]> {
  if (!isTauri()) return []
  try {
    return await invoke<R[]>("plugin:support|" + cmd)
  } catch {
    return []
  }
}
/** The four doors of the support line: health, the last day's count and the latest ten messages, masked. */
export const supportChannels = () => list<Channel>("support_channels")
/** The help-center support guides and the videos their flows have. */
export const supportGuides = () => list<HelpGuide>("support_guides")
/** The help videos: poster, mp4 and the guides that show each. */
export const supportVideos = () => list<HelpVideo>("support_videos")
/** The questions the knowledge base has no answer for, biggest group first. */
export const supportGaps = () => list<Gap>("support_gaps")
/** The user reports on GitHub in one state; rejects with why when `gh` cannot read them (unlike the lists above, an empty answer must not hide that). */
export function supportReports(state: ReportState): Promise<Report[]> {
  if (!isTauri()) return Promise.resolve([])
  return invoke<Report[]>("plugin:support|support_reports", { state })
}
/** The states of the reports tabs. */
export type ReportState = "open" | "accepted" | "fixing"

/** The stations a case passed (oldest first), read in Rust from the loop's trace file; empty outside the app or on any failure. */
export async function supportTrace(caseId: string): Promise<TraceLine[]> {
  if (!isTauri()) return []
  try {
    return await invoke<TraceLine[]>("plugin:support|support_trace", { caseId })
  } catch {
    return []
  }
}
/** This week's answers by outcome; null outside the app or on any failure. */
export async function supportRollup(): Promise<Rollup | null> {
  if (!isTauri()) return null
  try {
    return await invoke<Rollup>("plugin:support|support_trace_rollup")
  } catch {
    return null
  }
}
/** The files the verdict sends with the reply (read-only); empty outside the app or on any failure. */
export async function supportAttachments(caseId: string): Promise<Attachment[]> {
  if (!isTauri()) return []
  try {
    return await invoke<Attachment[]>("plugin:support|support_attachments", { caseId })
  } catch {
    return []
  }
}
/** «يجاوب لوحده»: the switch and its mode; null outside the app or when the loop does not answer. */
export async function autoStatus(): Promise<AutoStatus | null> {
  if (!isTauri()) return null
  try {
    return await invoke<AutoStatus>("plugin:support|support_auto_status")
  } catch {
    return null
  }
}
/** Turns «يجاوب لوحده» on or off; resolves with the new status. */
export const setAuto = (on: boolean) => typed<AutoStatus>("support_auto_set", { on })
