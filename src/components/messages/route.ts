// messages — where things are: which mailbox and folder the address names, the open message kept in the address, the merged
// lists' roles, and the lookups over folders and counts the page already holds. No React, no Tauri:
// node --test src/components/messages/route.test.ts
import { MAILBOXES } from "./config.ts"
import type { FolderCount, FolderRole, MailFolder } from "./types.ts"

/** The mailbox a department opens first: sales and business → sales@, everyone else → hi@. */
export function defaultMailbox(department: string | null | undefined): string {
  const d = (department ?? "").trim().toLowerCase()
  return d === "sales" || d === "business" ? MAILBOXES[1].address : MAILBOXES[0].address
}

// ---- folders and the address bar ------------------------------------------------------------------

/** The `box` query parameter: `hi` for hi@databayt.org. Another domain goes by its own name (`sajiyah`), since two domains can both have an `hi@`. */
export function boxOf(address: string): string {
  const [name = address, domain = ""] = address.toLowerCase().split("@")
  return !domain || domain === "databayt.org" ? name : (domain.split(".")[0] ?? name)
}

/** What the mailbox pill calls it: `hi@` for ours, the whole address for another domain. */
export const boxName = (address: string): string => (address.endsWith("@databayt.org") ? `${boxOf(address)}@` : address)

/** The mailboxes to offer: the company's two always, another domain's only where it is connected. */
export const offeredMailboxes = (connected: string[]): string[] =>
  MAILBOXES.map((m): string => m.address).filter((a) => a.endsWith("@databayt.org") || connected.includes(a))

/** The mailbox a `box` parameter names, or null (`all` names none: it spans them, see `isAllBox`). */
export function addressOfBox(box: string | null | undefined): string | null {
  const b = (box ?? "").trim().toLowerCase()
  return MAILBOXES.find((m) => boxOf(m.address) === b)?.address ?? null
}

/** The open message, kept in the address (`&uid=5`) so a refresh keeps it. In "all" rows it also names the mailbox (`a`) and folder (`f`). */
export interface Selection {
  uid: number
  /** The `box` id (`hi`), only when the list spans mailboxes. */
  box?: string
  /** The server's folder name, only when the list spans mailboxes. */
  folder?: string
}

function withSelection(q: URLSearchParams, sel?: Selection | null): string {
  if (sel) {
    q.set("uid", String(sel.uid))
    if (sel.box) q.set("a", sel.box)
    if (sel.folder) q.set("f", sel.folder)
  }
  return `?${q.toString()}`
}

/** The query string for a mailbox and folder: `?box=hi&folder=Archive&uid=5` (INBOX is the default and left out). */
export function mailQuery(address: string, folder: string, sel?: Selection | null): string {
  const q = new URLSearchParams({ box: boxOf(address) })
  if (folder && folder !== "INBOX") q.set("folder", folder)
  return withSelection(q, sel)
}

/** The selection an address carries, or null. */
export function selectionOf(params: { get(name: string): string | null }): Selection | null {
  const uid = Number(params.get("uid"))
  if (!Number.isInteger(uid) || uid <= 0) return null
  return { uid, box: params.get("a") || undefined, folder: params.get("f") || undefined }
}

// ---- the six generic folders: one list over every connected mailbox ----

/** The `box` value of the merged lists. */
export const ALL_BOX = "all"
/** The roles a merged list can span; `?box=all&folder=inbox|drafts|sent|archive|junk|trash`. */
export const ALL_FOLDERS = ["inbox", "drafts", "sent", "archive", "junk", "trash"] as const
export type AllFolder = (typeof ALL_FOLDERS)[number]

export const isAllBox = (box: string | null | undefined): boolean => (box ?? "").trim().toLowerCase() === ALL_BOX

/** The role a merged list shows; inbox when absent or unknown. */
export function allFolderOf(param: string | null | undefined): AllFolder {
  const p = (param ?? "").trim().toLowerCase()
  return ALL_FOLDERS.find((f) => f === p) ?? "inbox"
}

/** `?box=all&folder=sent` (inbox is the default and left out). */
export function allQuery(folder?: string | null, sel?: Selection | null): string {
  const q = new URLSearchParams({ box: ALL_BOX })
  const f = allFolderOf(folder)
  if (f !== "inbox") q.set("folder", f)
  return withSelection(q, sel)
}

/** The key of a row across mailboxes: uids repeat from one to the next. */
export const rowKey = (address: string, folder: string, uid: number): string => `${address}\u0000${folder}\u0000${uid}`

// ---- the mailbox filter ----

/**
 * The mailbox a remembered `box` value ("all", "hi", "sales") picks: its address, or null for All. A value
 * that names no mailbox, or one that is not connected (`connected` null: not known yet, so trusted), is All.
 */
export function pickedMailbox(value: string | null | undefined, connected: string[] | null): string | null {
  const address = addressOfBox(value)
  return address && (!connected || connected.includes(address)) ? address : null
}

/** A per-mailbox map (folders, counts) narrowed to one mailbox; null keeps every mailbox. */
export function onlyMailbox<T>(map: Record<string, T>, address: string | null): Record<string, T> {
  return address ? Object.fromEntries(Object.entries(map).filter(([a]) => a === address)) : map
}

/** Esc leaves full screen unless something already took it (a menu, popover or dialog closing on it). */
export function escLeavesFull(e: { key: string; defaultPrevented: boolean }, overlayOpen: boolean): boolean {
  return e.key === "Escape" && !e.defaultPrevented && !overlayOpen
}

// ---- counts ----

/** The counts of one folder, or null when unknown. */
export function countOf(counts: FolderCount[] | undefined, name: string): FolderCount | null {
  return counts?.find((c) => c.name === name) ?? null
}


/** The folder a `folder` parameter names among the mailbox's folders; INBOX when absent or unknown. */
export function folderFromParam(param: string | null | undefined, folders: Pick<MailFolder, "name">[]): string {
  const p = (param ?? "").trim()
  return p && folders.some((f) => f.name === p) ? p : "INBOX"
}

/** The server's name for the folder with a role. */
export function folderByRole(folders: MailFolder[], role: FolderRole): string | null {
  return folders.find((f) => f.role === role)?.name ?? null
}

/** The folder's role, `other` when unknown. */
export function roleOf(folders: MailFolder[], name: string): FolderRole {
  return folders.find((f) => f.name === name)?.role ?? (name === "INBOX" ? "inbox" : "other")
}
