// support — the TS face of rust.rs. IPC to the local Rust plugin; reads degrade to "nothing to show", actions reject with the message.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { SupportState } from "./types"

export const emptyState: SupportState = {
  cases: { updated: null, cases: [] },
  bench: { updated: null, stages: [] },
  kb: { date: null, entries: [] },
  runs: [],
}

/** The cases, bench, today's knowledge and each job's last run; null outside the app or on any failure. */
export async function supportState(): Promise<SupportState | null> {
  if (!isTauri()) return null
  try {
    return await invoke<SupportState>("plugin:support|support_state")
  } catch {
    return null
  }
}

function call(cmd: string, args?: Record<string, unknown>): Promise<string> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<string>("plugin:support|" + cmd, args)
}

/** What `loop.mjs status` prints. */
export const loopStatus = () => call("support_status")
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
/** Opens a draft in the default editor. */
export const editDraft = (path: string) => call("support_edit", { path }).then(() => undefined)
/** Opens a databayt GitHub link in the browser. */
export const openIssue = (url: string) => call("support_open_issue", { url }).then(() => undefined)
