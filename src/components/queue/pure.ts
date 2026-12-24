// queue — what node tests: filtering, grouping, counts, the draft under the editor. The script's order is kept.
import type { EmailQueueBrand, EmailQueueRow } from "../sales/email-queue-types.ts"
import { MAX_BODY, MAX_SUBJECT } from "./config.ts"

export type BrandFilter = "all" | "hogwarts" | "databayt"
export type GroupId = "waiting" | "held" | "sent"

export interface Group {
  id: GroupId
  rows: EmailQueueRow[]
}

export const groupOf = (status: string): GroupId => (status === "queued" ? "waiting" : status === "held" ? "held" : "sent")

export const filterRows = (rows: EmailQueueRow[], brand: BrandFilter): EmailQueueRow[] => (brand === "all" ? rows : rows.filter((r) => r.brand === brand))

/** Waiting, Held, Sent, each in the order the rows came; an empty group is left out. */
export function groupRows(rows: EmailQueueRow[]): Group[] {
  return (["waiting", "held", "sent"] as const).map((id) => ({ id, rows: rows.filter((r) => groupOf(r.status) === id) })).filter((g) => g.rows.length > 0)
}

/** The brands that are off or say why, narrowed to the filter. */
export const brandNotes = (brands: EmailQueueBrand[], filter: BrandFilter): EmailQueueBrand[] =>
  brands.filter((b) => (b.on === false || b.why !== "") && (filter === "all" || b.brand === filter))

/** The first lines of the body, on one line. */
export const preview = (body: string): string => body.replace(/\s+/g, " ").trim().slice(0, 200)

export interface Words {
  subject: string
  body: string
}

/** An email being rewritten: the words as they are now and as they were when Edit was pressed. */
export interface Draft extends Words {
  id: string
  was: Words
}

export const draftOf = (row: EmailQueueRow): Draft => ({ id: row.id, subject: row.subject, body: row.body, was: { subject: row.subject, body: row.body } })

export const isDirty = (d: Draft | null): boolean => !!d && (d.subject !== d.was.subject || d.body !== d.was.body)

export type Problem = "noSubject" | "longSubject" | "noBody" | "longBody"

/** Why these words cannot be saved (characters, as rust counts them), or null. */
export function problemOf(d: Words): Problem | null {
  if (!d.subject.trim()) return "noSubject"
  if ([...d.subject].length > MAX_SUBJECT) return "longSubject"
  if (!d.body.trim()) return "noBody"
  if ([...d.body].length > MAX_BODY) return "longBody"
  return null
}

/** The list with one row replaced by the script's new one. */
export const patchRow = (rows: EmailQueueRow[], row: EmailQueueRow): EmailQueueRow[] => rows.map((r) => (r.id === row.id ? row : r))

export const queueHref = (lang: string, id?: string | null): string => `/${lang}/queue/${id ? `?item=${encodeURIComponent(id)}` : ""}`
