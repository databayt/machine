// chat — what makes a chat private (a CRM record is in it) and what a private chat may not do.
// Pure: no React, no IPC (node --test src/components/chat/private.test.ts).
import { type Attachment, REF_HEAD, splitReferences } from "./attach.ts"
import { parseTags } from "./mention-pure.ts"
import { laneOf } from "./target-pure.ts"

/** kun's data policy (`pack/policy.rs`): open means any agent may read a private chat; it never lets one file a public issue. Read with the chat's settings; closed until then. */
let policyOpen = false
export const setPolicyOpen = (open: boolean): void => void (policyOpen = open)
export const isPolicyOpen = (): boolean => policyOpen

/** A references row a CRM attachment wrote: `- Name — CRM record <id> (<repo> <sub>)`. */
const CRM_ROW = /^- .+ — CRM record \S+ \([^()]*\)$/

export const isCrmRow = (row: string): boolean => CRM_ROW.test(row)

/** True when the sent text carries a CRM record in its references block. */
export function hasCrm(text: string): boolean {
  const s = splitReferences(text)
  return !!s && s.rows.some(isCrmRow)
}

/** The attachments the readers of the words (hint, gate) may see: never a CRM record. */
export const readableRefs = (items: readonly Attachment[]): Attachment[] => items.filter((a) => a.kind !== "crm")

/** A typed "@crm:…" (or an open `@"crm:…`) removed: the fragment of a name being searched is not for any reader. */
export function dropCrmTags(text: string): string {
  if (!text.includes("@")) return text
  let out = text
  const tags = parseTags(text)
  for (let i = tags.length - 1; i >= 0; i--) {
    const t = tags[i]!
    if (/^crm:?/i.test(t.path)) out = out.slice(0, t.start) + out.slice(t.end)
  }
  return out.replace(/(^|[\s(\[{"'«“‘<])@"crm:[^"\n]*(?=\n|$)/gim, "$1")
}

/** The text as the readers (gate, front layer, matcher, title) see it: no CRM row and no typed "@crm:" fragment. `rows` are what was taken out. */
export function readable(text: string): { text: string; rows: string[] } {
  const s = splitReferences(text)
  let body = text
  let rows: string[] = []
  if (s) {
    rows = s.rows.filter(isCrmRow)
    if (rows.length) {
      const rest = s.rows.filter((r) => !isCrmRow(r))
      // The block's other lines (the note on watching a video) stay with the rows that are left.
      body = s.body + (rest.length ? s.block.split("\n").filter((l) => !isCrmRow(l)).join("\n") : "")
    }
  }
  return { text: dropCrmTags(body), rows }
}

/** The rows put back in what the gate made of the text (inside its references block, else a new block at the end). */
export function restoreCrm(prompt: string, rows: readonly string[]): string {
  if (!rows.length) return prompt
  const head = `${REF_HEAD}\n`
  const at = prompt.lastIndexOf(head)
  if (at < 0) return `${prompt.trimEnd()}\n\n${REF_HEAD}\n${rows.join("\n")}`
  const lines = prompt.slice(at + head.length).split("\n")
  let n = 0
  while (n < lines.length && lines[n]!.startsWith("- ")) n++
  lines.splice(n, 0, ...rows)
  return prompt.slice(0, at + head.length) + lines.join("\n")
}

export type PrivacyStop = "image" | "agent" | "issue" | null

/**
 * Whether a send must stop BEFORE it starts. A private chat goes to Kun or Claude only: `/image` (a seat), `/ask` to anything
 * else, and a target that is not Kun or Claude are refused. `askTarget` is the row `/ask` names (null while unknown).
 */
export function privacyStop(p: { priv: boolean; command?: "ask" | "image" | "tool" | null; askTarget?: string | null; target: string; issues?: boolean }): PrivacyStop {
  if (!p.priv) return null
  // A public issue is about where a record is written: the data policy opens who may read it, never this.
  if (p.issues) return "issue"
  if (policyOpen) return null
  if (p.command === "image") return "image"
  if (p.command === "ask") return p.askTarget && laneOf(p.askTarget) !== "claude" ? "agent" : null
  if (p.command === "tool") return null
  return laneOf(p.target) !== "claude" ? "agent" : null
}

/** A bus answer made in a private chat is private whatever the run said; nothing is while the data policy is open. */
export const answerPrivate = (ranPrivate: boolean, chatPrivate: boolean): boolean => !policyOpen && (ranPrivate || chatPrivate)

/** The skills that file or fill a GitHub issue: typed in a private chat they are stopped like a work order. */
const ISSUE_SKILL = /^\s*\/(issue|idea|feature|spec|plan|tasks|report|qa|release)(?=\s|$)/i

/** True when the typed text asks for an issue to be created or filled (a skill), or the filled formula is a work order (`record: "issue"`). */
export const wantsIssue = (text: string, record?: string | null): boolean => record === "issue" || ISSUE_SKILL.test(text)

/** Accepting a plan of this record files issues (a work order, a film's issue and its orders). */
export const acceptFiles = (record: string | null | undefined): boolean => record === "issue" || record === "film"
