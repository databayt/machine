// support — the Reports board's IPC to the `reports` plugin; actions reject with the message, reads degrade to null outside the app.
import { invoke, isTauri } from "@tauri-apps/api/core"

import { rejectReport, takeReport } from "../needs/actions"
import type { Board, Detail } from "../reports/types"

export { rejectReport, takeReport }

/** Every report with its stage; null outside the app. */
export const loadBoard = (): Promise<Board | null> => (isTauri() ? invoke<Board>("plugin:reports|reports_board") : Promise.resolve(null))
export const reportDetail = (reportRef: string): Promise<Detail> => invoke<Detail>("plugin:reports|report_detail", { reportRef })
/** Opens the n-th file of a report with the default app (images, audio and video only). */
export const openEvidence = (reportRef: string, n: number): Promise<void> => invoke("plugin:reports|report_evidence", { reportRef, n })
export const undoReport = (repo: string, number: number, reportRef: string): Promise<void> => invoke("plugin:reports|undo_report", { repo, number, reportRef })
export const pauseReports = (on: boolean, why: string): Promise<void> => invoke("plugin:reports|pause_reports", { on, why })
