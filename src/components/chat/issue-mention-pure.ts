// chat — "#": the open GitHub issues of the chat's repo. Digits match by number, words search the titles; a pick writes `#123`
// and attaches the issue's address as a chip. Pure (node --test src/components/chat/trigger.test.ts).
import type { Attachment } from "./attach.ts"
import { fold } from "./mention-rank.ts"
import { trigger as X } from "./trigger-config.ts"
import { isolate } from "./command-parse.ts"
import type { SlashEntry } from "./keywords.ts"

/** The fields of an open issue the menu reads (`GhIssue` has more). */
export interface IssueLike {
  repo: string
  number: number
  title: string
  url: string
  updatedAt?: string
}

/** The "#fragment" under the caret: it starts the text or follows whitespace or an opening bracket, and holds no whitespace or "#". */
export function hashContext(text: string, caret: number): { start: number; fragment: string } | null {
  const before = text.slice(0, caret)
  const m = before.match(/(?:^|[\s(\[{"'«“])#([^\s#]*)$/)
  if (!m) return null
  return { start: before.length - m[1]!.length - 1, fragment: m[1]! }
}

/** One line: a title that would break the references block is tidied. */
const oneLine = (s: string): string => s.replace(/\s+/g, " ").replace(/ — /g, " - ").trim().slice(0, 80)

/**
 * The issues a fragment names. Only digits: the issues whose number starts with them (exact first). Words: those whose title holds
 * every word. Nothing typed: the most recently updated. At most `max`.
 */
export function filterIssues(issues: readonly IssueLike[] | null | undefined, fragment: string, max = 8): IssueLike[] {
  if (!issues?.length) return []
  const f = fragment.trim()
  const byNew = (a: IssueLike, b: IssueLike) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "") || b.number - a.number
  if (!f) return [...issues].sort(byNew).slice(0, max)
  if (/^\d+$/.test(f)) {
    const hits = issues.filter((i) => String(i.number).startsWith(f))
    return hits.sort((a, b) => Number(String(b.number) === f) - Number(String(a.number) === f) || byNew(a, b)).slice(0, max)
  }
  const words = fold(f).split(" ").filter(Boolean)
  if (!words.length) return []
  return issues.filter((i) => words.every((w) => fold(i.title).includes(w))).sort(byNew).slice(0, max)
}

/** The "#" menu's rows. The number leads each row, isolated so an Arabic title cannot flip it. */
export function issueRows(issues: readonly IssueLike[]): SlashEntry[] {
  return issues.map((i) => ({
    kind: "issue" as const,
    id: i.url,
    name: `#${i.number}`,
    title: oneLine(i.title),
    hint: isolate(`#${i.number}`),
    keywords: [],
    value: `#${i.number}`,
    group: 11 as const,
  }))
}

/** The chip a picked issue becomes: the title with its number, and the issue's address as the reference. */
export const issueAttachment = (i: IssueLike): Attachment => ({
  key: i.url,
  kind: "link",
  title: `#${i.number} ${oneLine(i.title)}`,
  ref: i.url,
})

/** A note row when the issues cannot be read (gh missing or signed out), or none matches. */
export const issueNote = (id: "none" | "error", isAr: boolean, reason?: string | null): SlashEntry => ({
  kind: "note",
  id,
  name: id,
  title: id === "none" ? (isAr ? X.issuesNone.ar : X.issuesNone.en) : `${isAr ? X.issuesError.ar : X.issuesError.en} ${(reason ?? "").slice(0, 80)}`.trim(),
  hint: "",
  keywords: [],
  group: 11,
})
