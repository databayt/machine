// chat — what the bus puts into the chat: a `bus://result` event from Rust, checked and turned into a chat result. Pure: no React,
// no IPC (node --test src/components/chat/bus-result.test.ts). The text is a model's: it is shown as text only, and
// the kun-* blocks inside it are cut so they can never open a card.
import { BLOCKS } from "./block-pure.ts"
import type { BusKind, BusResult } from "../door/types.ts"
import { AGENTS } from "./target-pure.ts"

export type { BusKind, BusResult }

const KINDS: readonly string[] = ["post", "answer", "image"]
/** Text with every kun-* block cut out, closed or not: only the turns of this app's own agent runs may carry cards. */
export function stripBlocks(text: string): string {
  const re = new RegExp("```\\s*(?:" + BLOCKS.join("|") + ")[\\s\\S]*?(?:```|$)", "gi")
  return text.replace(re, "").replace(/\n{3,}/g, "\n\n")
}

const MAX_TEXT = 64 * 1024
const MAX_FILES = 8

const str = (v: unknown, max: number): string | null => (typeof v === "string" ? v.slice(0, max) : null)

/** The payload as a BusResult, or null when it is not one (a wrong shape, an unknown kind, no job, a file path with control characters). */
export function validBusResult(x: unknown): BusResult | null {
  if (!x || typeof x !== "object") return null
  const r = x as Record<string, unknown>
  const job = str(r.job_id, 100)
  const from = str(r.from, 60)
  const title = str(r.title, 200)
  const text = str(r.text, MAX_TEXT)
  if (!job?.trim() || from === null || title === null || text === null) return null
  if (typeof r.kind !== "string" || !KINDS.includes(r.kind)) return null
  if (typeof r.ok !== "boolean") return null
  const files = r.files === undefined ? [] : r.files
  if (!Array.isArray(files) || files.some((f) => typeof f !== "string")) return null
  // eslint-disable-next-line no-control-regex
  const paths = (files as string[]).filter((f) => f.trim() && f.length <= 1000 && !/[\u0000-\u001f]/.test(f)).slice(0, MAX_FILES)
  return { job_id: job, kind: r.kind as BusKind, from, title, text, files: paths, ok: r.ok, private: r.private === true }
}

/** An agent's readable name: its row name ("codex" → "Codex"), "Kun", or the word itself. */
export function fromName(from: string): string {
  const f = from.trim().toLowerCase()
  if (f === "kun" || f === "claude") return AGENTS.find((a) => a.driver === "claude")?.name ?? "Claude Code"
  return AGENTS.find((a) => a.driver === f)?.name ?? (from.trim() || "Agent")
}

export interface BusView {
  source: string
  title: string
  body: string
  files: string[]
}

/** What the chat shows for a result: the readable source, the title, the text with its kun-* blocks cut, the picture paths. */
export function busView(r: BusResult, failedText: string): BusView {
  const body = stripBlocks(r.text).trim()
  return { source: fromName(r.from), title: r.title.trim(), body: body || (r.ok ? "" : failedText), files: r.files }
}

/** Whether this chat started the run the result is for. */
export const isMine = (jobs: ReadonlySet<string>, r: BusResult): boolean => jobs.has(r.job_id)

/** Remembers a job id, forgetting the oldest beyond `cap`. */
export function rememberJob(jobs: Set<string>, id: string, cap = 200): void {
  jobs.add(id)
  while (jobs.size > cap) jobs.delete(jobs.values().next().value as string)
}

/** The last path part, for alt text. */
export const baseName = (p: string): string => p.split(/[\\/]/).filter(Boolean).pop() ?? p
