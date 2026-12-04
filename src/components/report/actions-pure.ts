// The report block's IPC mapping, kept free of Tauri imports so `node --test` can run it.
import type { MineResult, MyReport, ReportError, SubmitResult } from "./schema.ts"

/** Rust errors arrive as plain strings (`NetError` serialized): sort them into the block's error codes. */
export function errorCode(e: unknown): ReportError {
  const text = typeof e === "string" ? e : e instanceof Error ? e.message : ""
  if (/no machine token/i.test(text) || /kun answered 40[13]\b/.test(text)) return "config"
  if (/kun answered 4(13|15|22)\b/.test(text) || /^report /i.test(text)) return "invalid"
  return "unavailable"
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v)
}

/** kun's `{ref, status, issue?}` into the block's `SubmitResult`. A shape we do not recognise is "unavailable", never a fake success. */
export function toSubmitResult(raw: unknown): SubmitResult {
  if (!isRecord(raw) || typeof raw.ref !== "string" || !raw.ref) return { ok: false, error: "unavailable" }
  const status = raw.status === "filed" ? "filed" : "received"
  const issue = raw.issue
  if (status === "filed" && isRecord(issue) && typeof issue.number === "number" && typeof issue.url === "string") {
    return { ok: true, ref: raw.ref, status, issue: { number: issue.number, url: issue.url } }
  }
  return { ok: true, ref: raw.ref, status: "received" }
}

const STATUSES = ["open", "triaged", "in-progress", "resolved", "closed-not-planned"] as const

/** kun's `{reports:[...]}` into `MineResult`; a row that is not a report is dropped, an unknown status reads as open. */
export function toMineResult(raw: unknown): MineResult {
  if (!isRecord(raw) || !Array.isArray(raw.reports)) return { ok: false, error: "unavailable" }
  const reports: MyReport[] = []
  for (const r of raw.reports) {
    if (!isRecord(r) || typeof r.ref !== "string" || typeof r.title !== "string") continue
    const status = STATUSES.find((s) => s === r.status) ?? "open"
    reports.push({
      ref: r.ref,
      title: r.title,
      status,
      kind: typeof r.kind === "string" ? r.kind : "",
      updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : "",
      ...(typeof r.issueUrl === "string" ? { issueUrl: r.issueUrl } : {}),
    })
  }
  return { ok: true, reports }
}

/** The mime without parameters (`audio/webm;codecs=opus` -> `audio/webm`), which is what the Rust side allows. */
export function baseMime(type: string): string {
  return type.split(";")[0]?.trim().toLowerCase() ?? ""
}
