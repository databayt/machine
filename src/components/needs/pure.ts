// needs — the pure half: what a row is, how rows rank, which key opens which. No React, no IPC, so node can test it.
import { issueAt, type IssueAt } from "../tasks/issue-page-pure.ts"
import type { Need } from "./types.ts"

export type Kind = "chat-question" | "chat-limit" | "issue-human" | "issue-review" | "report-hold" | "draft" | "main-red"

/** A row of the list: a Rust `Need`, or a social draft the page turned into one. */
export type Row = Omit<Need, "kind"> & { kind: Kind }

/** Lower is more blocking: a stalled chat or a person-gate stops work now; a review or a draft can wait a day. */
const BLOCKING: Record<Kind, number> = { "chat-question": 0, "chat-limit": 0, "issue-human": 1, "report-hold": 1, draft: 2, "issue-review": 3, "main-red": 1 }

/** Most blocking first, newest first inside a rank, then by id so the order never flickers. */
export function rank(rows: Row[]): Row[] {
  return [...rows].sort((a, b) => BLOCKING[a.kind] - BLOCKING[b.kind] || b.at - a.at || a.id.localeCompare(b.id))
}

/** Rows seen under more than one source are kept once (the first wins). */
export function dedupe(rows: Row[]): Row[] {
  const seen = new Set<string>()
  return rows.filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)))
}

/** A chat row (a question, a usage limit) older than this is no longer waiting on anyone. */
export const CHAT_MAX_AGE_S = 7 * 24 * 3600

/** Local midnight of the day `nowMs` falls in, in ms. */
export function startOfDay(nowMs: number): number {
  const d = new Date(nowMs)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** Drops stale chat rows (older than 7 days; an unknown time, `at` 0, is kept). Issue, report and draft rows are not touched here. */
export function fresh(rows: Row[], nowMs: number = Date.now()): Row[] {
  const now = Math.floor(nowMs / 1000)
  return rows.filter((r) => !((r.kind === "chat-question" || r.kind === "chat-limit") && r.at > 0 && now - r.at > CHAT_MAX_AGE_S))
}

/** A social draft that waits for a yes, as a row. `answeredAt` / `createdAt` are ISO strings. */
export function rowOfDraft(
  d: { id: string; brand: string; ar: string; en: string; answeredAt: string | null; createdAt: string; plannedFor?: string | null },
  nowMs: number = Date.now(),
): Row | null {
  // A draft planned for a day that has passed is stale; one waiting with no plan, or planned for today or later, stays.
  if (d.plannedFor) {
    const planned = Date.parse(d.plannedFor)
    if (Number.isFinite(planned) && planned < startOfDay(nowMs)) return null
  }
  const text = (d.ar?.trim() || d.en?.trim() || "").replace(/\s+/g, " ")
  if (!text) return null
  const at = Date.parse(d.answeredAt ?? d.createdAt)
  return { id: `draft:${d.id}`, kind: "draft", title: text.length > 120 ? `${text.slice(0, 119)}…` : text, source: d.brand, at: Number.isFinite(at) ? Math.floor(at / 1000) : 0 }
}

/**
 * Where Enter goes: a chat to `/?s=<id>` inside the app, a draft to the home screen, an issue to its page in the
 * dialog, any other address to the browser.
 */
export type Target = { kind: "route"; path: string } | { kind: "issue"; at: IssueAt } | { kind: "external"; url: string } | null

export function targetOf(r: Row, lang: string): Target {
  if (r.session) return { kind: "route", path: `/${lang}/?s=${encodeURIComponent(r.session)}` }
  const at = issueAt(r.url)
  if (at) return { kind: "issue", at }
  if (r.url) return { kind: "external", url: r.url }
  if (r.kind === "chat-limit" || r.kind === "draft") return { kind: "route", path: `/${lang}/` }
  return null
}

/** The row a key points at: J / ArrowDown and K / ArrowUp move (clamped), a digit 1-9 jumps to that row; null when the key is not ours. */
export function moveFocus(key: string, focus: number, count: number): number | null {
  if (count === 0) return null
  if (key === "j" || key === "ArrowDown") return Math.min(focus + 1, count - 1)
  if (key === "k" || key === "ArrowUp") return Math.max(focus - 1, 0)
  if (/^[1-9]$/.test(key)) {
    const i = Number(key) - 1
    return i < count ? i : null
  }
  return null
}

/** Whole minutes / hours / days since `at` (seconds), shortest unit; "" when unknown. */
export function waited(at: number, nowMs: number, isAr: boolean): string {
  if (!at) return ""
  const s = Math.max(0, Math.floor(nowMs / 1000) - at)
  const [n, en, ar] = s < 3600 ? [Math.max(1, Math.floor(s / 60)), "m", "د"] : s < 86400 ? [Math.floor(s / 3600), "h", "س"] : [Math.floor(s / 86400), "d", "ي"]
  return isAr ? `${n}${ar}` : `${n}${en}`
}

/** A report row: the judge held it, and the two buttons act on `repo` + `number` read from its source (`repo#number`). */
export function reportRef(r: Row): { repo: string; number: number } | null {
  const m = /^([A-Za-z0-9._-]+)#(\d+)$/.exec(r.source)
  return r.kind === "report-hold" && m ? { repo: m[1], number: Number(m[2]) } : null
}

/** A held report is also an `issue-human` (the judge labelled it `needs-human`): the report row, which has the buttons, wins. */
export function withoutReportIssues(rows: Row[]): Row[] {
  const reports = new Set(rows.filter((r) => r.kind === "report-hold").map((r) => r.source))
  return rows.filter((r) => r.kind === "report-hold" || !(r.kind.startsWith("issue-") && reports.has(r.source)))
}
