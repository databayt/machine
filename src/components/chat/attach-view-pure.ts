// chat — how an attachment is drawn: a square picture tile, or a card with the file's type under its name.
import { type Attachment, REF_HEAD, kindOf, rowTitle } from "./attach.ts"

const ext = (path: string): string => path.split(/[\\/]/).pop()?.split(".").slice(1).pop()?.toLowerCase() ?? ""

export type TileSource = { url: string } | { path: string } | null

/** Where a tile's picture comes from; null draws a card. Only png and jpeg files on this computer are read. */
export function tileSource(a: Attachment): TileSource {
  if (a.thumb) return { url: a.thumb }
  if (a.kind !== "image") return null
  if (/^https?:\/\//i.test(a.ref)) return { url: a.ref }
  return ["png", "jpg", "jpeg"].includes(ext(a.ref)) ? { path: a.ref } : null
}

export type FileTone = "red" | "green" | "blue" | "orange" | "gray"

const TYPES: [string[], string, FileTone][] = [
  [["pdf"], "PDF", "red"],
  [["csv", "xlsx", "xls"], "Spreadsheet", "green"],
  [["doc", "docx", "md", "txt"], "Document", "blue"],
  [["ppt", "pptx"], "Presentation", "orange"],
]

/** The label and colour of a file's card, by its extension. */
export function fileType(path: string): { label: string; tone: FileTone } {
  const e = ext(path)
  const hit = TYPES.find(([list]) => list.includes(e))
  if (hit) return { label: hit[1], tone: hit[2] }
  return { label: e ? e.toUpperCase() : "File", tone: "gray" }
}

/**
 * A sent message as the transcript draws it: the person's words, and what they attached as tiles and cards. The references
 * block that `withReferences` appends is read back here, never shown. Null when there is no block with rows. The words may
 * be empty (pictures alone); the text itself is untouched, so Retry still re-sends it whole.
 */
export function sentAttachments(text: string): { body: string; items: Attachment[] } | null {
  const at = text.lastIndexOf(`\n\n${REF_HEAD}\n`)
  if (at < 0) return null
  const rows = text.slice(at).split("\n").slice(3).filter((l) => l.startsWith("- "))
  const items = rows.map((row): Attachment => {
    const title = rowTitle(row)
    const cut = row.indexOf(" — ")
    const ref = (cut > 0 ? row.slice(cut + 3) : title).trim()
    const kind = /^https?:\/\//i.test(ref) && kindOf(ref.split(/[?#]/)[0]) === "file" ? "link" : kindOf(ref.split(/[?#]/)[0])
    return { key: ref, kind, title, ref }
  })
  return items.length ? { body: text.slice(0, at), items } : null
}
