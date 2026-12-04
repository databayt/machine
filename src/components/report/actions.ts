// report — the TS face of network/report.rs (IPC to the local Rust plugin). Outside the app every call answers "unavailable".
import { invoke, isTauri } from "@tauri-apps/api/core"

import { baseMime, errorCode, toMineResult, toSubmitResult } from "./actions-pure"
import type { buildReportPayload } from "./payload"
import type { MineResult, SubmitResult } from "./schema"

/** Files a report with kun (`POST /api/machine/report`). */
export async function submitReport(payload: ReturnType<typeof buildReportPayload>): Promise<SubmitResult> {
  if (!isTauri()) return { ok: false, error: "unavailable" }
  try {
    return toSubmitResult(await invoke<unknown>("plugin:network|report_submit", { payload }))
  } catch (e) {
    return { ok: false, error: errorCode(e) }
  }
}

/** This login's own reports, newest first. */
export async function myReports(): Promise<MineResult> {
  if (!isTauri()) return { ok: false, error: "unavailable" }
  try {
    return toMineResult(await invoke<unknown>("plugin:network|report_mine"))
  } catch (e) {
    return { ok: false, error: errorCode(e) }
  }
}

/** Uploads a voice note; its key, or null on any failure (the report still goes without it). */
export async function uploadReportFile(blob: Blob, filename: string): Promise<string | null> {
  if (!isTauri()) return null
  try {
    const bytes = Array.from(new Uint8Array(await blob.arrayBuffer()))
    return await invoke<string>("plugin:network|report_upload", { bytes, filename, mime: baseMime(blob.type) })
  } catch {
    return null
  }
}
