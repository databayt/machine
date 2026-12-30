// chat — what the composer carries besides text: attachments and the references block they become.
import { PICK_EXTENSIONS } from "../media/kinds.ts"
import type { MediaItem } from "../media/types"
import type { PickedRepo } from "../repositories/pure"

export interface Attachment {
  /** Unique within the composer: the library id, or the file path. */
  key: string
  kind: "image" | "video" | "audio" | "folder" | "link" | "file" | "whatsapp" | "repo" | "crm" | "cloud" | "session"
  title: string
  /** The CDN url or the absolute local path, as the message cites it. */
  ref: string
  /** A 40px thumbnail for library items. */
  thumb?: string
  /** A folder on this computer the run may open because of this attachment (a repo's local clone). */
  dir?: string
}

export const itemTitle = (i: MediaItem, isAr: boolean): string =>
  (isAr ? i.title_ar || i.title_en : i.title_en || i.title_ar) || i.id

export const fromItem = (i: MediaItem, isAr: boolean): Attachment => ({
  key: i.id,
  kind: i.kind === "video" ? "video" : "image",
  title: itemTitle(i, isAr),
  ref: i.url,
  thumb: i.thumb || undefined,
})

export const kindOf = (path: string): Attachment["kind"] => {
  const ext = path.split(".").pop()?.toLowerCase() ?? ""
  if (PICK_EXTENSIONS.image.includes(ext)) return "image"
  if (PICK_EXTENSIONS.video.includes(ext)) return "video"
  if (PICK_EXTENSIONS.audio.includes(ext)) return "audio"
  return "file"
}

export const fromPath = (path: string): Attachment => ({
  key: path,
  kind: kindOf(path),
  title: path.split(/[\\/]/).pop() || path,
  ref: path,
})

export const fromFolder = (path: string): Attachment => ({
  key: path,
  kind: "folder",
  title: path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || path,
  ref: path,
})

/** A WhatsApp chat on this computer: the message cites its row id, which the support scripts read. */
export const fromWhatsApp = (chat: { id: number; name: string }): Attachment => ({
  key: `whatsapp:${chat.id}`,
  kind: "whatsapp",
  title: chat.name,
  ref: `WhatsApp chat #${chat.id} on this computer (read it with scripts/support/wa-read.sh <school> ${chat.id})`,
})

/** A repo picked on the Repos tab: the message cites its GitHub address, and the clone's folder when it is on this computer. */
export const fromRepo = (p: PickedRepo): Attachment => ({
  key: `repo:${p.key}`,
  kind: "repo",
  title: p.title,
  ref: p.url + (p.local ? ` (local: ${p.local})` : ""),
  ...(p.local ? { dir: p.local } : {}),
})

/** One line, no row separator inside: a name that would break the references block is tidied. */
const oneLine = (s: string): string => s.replace(/\s+/g, " ").replace(/ — /g, " - ").trim().slice(0, 80)

/** A CRM record picked with "@crm:": only its name and id travel (never a phone, an email or a note). Private: see private-pure.ts. */
export const fromCrm = (r: { id: string; name: string }, repo: string, sub: string): Attachment => ({
  key: `crm:${repo}:${r.id}`,
  kind: "crm",
  title: oneLine(r.name) || r.id,
  ref: `CRM record ${r.id} (${repo} ${sub})`,
})

/** The note an archive item carries: the company Drive is read with rclone. */
export const ARCHIVE_NOTE = "(company Drive: read it with rclone cat, or rclone copy to a temporary folder)"

/** An item of the company Drive archive (`hidrive:archive/…`): cited by its rclone path, never opened as a folder. */
export const fromArchive = (path: string): Attachment => ({
  key: path,
  kind: "cloud",
  title: path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || path,
  ref: `${path} ${ARCHIVE_NOTE}`,
})

/** A pasted web address; null when it is not one. */
export function fromLink(raw: string): Attachment | null {
  const value = raw.trim()
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(value) ? value : `https://${value}`)
    if (!/^https?:$/.test(url.protocol) || !url.hostname.includes(".")) return null
    return { key: url.href, kind: "link", title: url.hostname + (url.pathname === "/" ? "" : url.pathname), ref: url.href }
  } catch {
    return null
  }
}

/** The heading of the references block that `withReferences` appends. */
export const REF_HEAD = "مراجع / References:"

/** What an agent is told when a video on this computer is attached: it cannot open one, but it can read its pictures and words. */
export const VIDEO_NOTE = 'To watch a video above: node ~/kun/.claude/scripts/watch-video.mjs "<its path>" (prints picture sheets to Read, and what is said, with times).'

/** The text plus a trailing references block; the text alone when nothing is attached. */
export function withReferences(text: string, items: Attachment[]): string {
  if (!items.length) return text
  const rows = items.map((a) => `- ${a.title} — ${a.ref}`).join("\n")
  return `${text}\n\n${REF_HEAD}\n${rows}`
}

/**
 * The exact inverse of `withReferences`: the person's words, the "- title — ref" rows, and the block as sent
 * (`body + block === text`). Null when there is no block, or nothing but a block (the words would be empty).
 * Retry re-sends the whole text, so attachments are recovered from the text, never from a second field.
 */
export function splitReferences(text: string): { body: string; rows: string[]; block: string } | null {
  const at = text.lastIndexOf(`\n\n${REF_HEAD}\n`)
  if (at < 0) return null
  const body = text.slice(0, at)
  if (!body.trim()) return null
  const block = text.slice(at)
  const rows = block.split("\n").slice(3).filter((l) => l.startsWith("- "))
  if (!rows.length) return null
  return { body, rows, block }
}

/**
 * The prompt as an agent gets it: `VIDEO_NOTE` at the end when its references name a video on this computer. Added at the last
 * step (`ask`), so the gate, the routing, the title and the transcript never read words the person did not write.
 */
export function withVideoNote(prompt: string): string {
  const refs = splitReferences(prompt)?.rows.map((r) => r.slice(r.lastIndexOf(" — ") + 3).trim()) ?? []
  return refs.some((r) => !/^https?:\/\//i.test(r) && kindOf(r) === "video") ? `${prompt}\n${VIDEO_NOTE}` : prompt
}

/** The title of one references row (`- title — ref`). */
export const rowTitle = (row: string): string => {
  const t = row.replace(/^- /, "")
  const k = t.indexOf(" — ")
  return (k > 0 ? t.slice(0, k) : t).trim()
}

/** Adds `more`, skipping keys already attached. */
export const mergeAttachments = (have: Attachment[], more: Attachment[]): Attachment[] => [
  ...have,
  ...more.filter((m) => !have.some((h) => h.key === m.key)),
]
