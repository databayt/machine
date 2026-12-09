// chat — what a sent message does with its tags: the attachments they name, the folders a chat may open, the local paths cited.
// Pure: no React, no IPC (node --test src/components/chat/mention.test.ts).
import type { PathMatch } from "../files/types.ts"
import { type Attachment, fromArchive, fromFolder, fromPath, splitReferences } from "./attach.ts"

// ---- sending ----

/** The attachments for the tags that exist: a folder or a file, cited with the absolute path. A tag that did not resolve is not here. */
export function tagAttachments(found: readonly (PathMatch | null | undefined)[]): Attachment[] {
  const out: Attachment[] = []
  for (const m of found) {
    if (!m) continue
    const a = m.path.startsWith("hidrive:") ? fromArchive(m.path) : m.dir ? fromFolder(m.path.replace(/[\\/]+$/, "") || m.path) : fromPath(m.path)
    if (!out.some((x) => x.key === a.key)) out.push(a)
  }
  return out
}

/** The folders among the attachments: what `ask` opens for the run. */
export const dirsOf = (list: readonly Attachment[]): string[] => [
  ...new Set(list.flatMap((a) => (a.kind === "folder" && !a.ref.startsWith("hidrive:") ? [a.ref] : a.dir ? [a.dir] : []))),
]

/** The chat's folders with more added; at most `cap`, the newest kept. A later turn of the same chat keeps them. */
export function mergeDirs(have: readonly string[], more: readonly string[] | null | undefined, cap = 20): string[] {
  const out = [...have]
  for (const d of more ?? []) if (d && !out.includes(d)) out.push(d)
  return out.slice(-cap)
}

/** The local paths a message cites in its References block (absolute, `~`, or a drive): what a web seat cannot open. */
export function localRefs(text: string): string[] {
  const s = splitReferences(text)
  if (!s) return []
  return s.rows
    .map((r) => r.replace(/^- /, ""))
    .map((r) => (r.includes(" — ") ? r.slice(r.indexOf(" — ") + 3).trim() : ""))
    .filter((ref) => /^(\/|~|hidrive:|[A-Za-z]:[\\/])/.test(ref))
}
