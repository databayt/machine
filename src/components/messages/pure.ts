// messages — pure helpers (no React, no Tauri): node --test src/components/messages/pure.test.ts
import { copy, MAILBOXES, type ErrorCode, type Text } from "./config.ts"
import type { FolderCount, FolderRole, MailFolder, MailMessage, MailPage, MailSummary, Party } from "./types.ts"

/** The mailbox a department opens first: sales and business → sales@, everyone else → hi@. */
export function defaultMailbox(department: string | null | undefined): string {
  const d = (department ?? "").trim().toLowerCase()
  return d === "sales" || d === "business" ? MAILBOXES[1].address : MAILBOXES[0].address
}

/** The words for an error from rust. Anything unknown is the general failure; a password is never in it. */
export function errorText(err: unknown): Text {
  const code = typeof err === "string" ? err : err instanceof Error ? err.message : ""
  return code in copy.errors ? copy.errors[code as ErrorCode] : copy.errors.failed
}

/** The code itself, for the places that branch on it (a bad password keeps the connect form open). */
export function errorCode(err: unknown): string {
  const code = typeof err === "string" ? err : err instanceof Error ? err.message : ""
  return code in copy.errors ? code : "failed"
}

/** "Name <addr>" or the address, or the name alone. */
export function who(p: Party | null | undefined, fallback: string): string {
  if (!p) return fallback
  return p.name.trim() || p.addr.trim() || fallback
}

/** The addresses typed in a To/Cc line: split on commas, semicolons and whitespace; blanks gone. */
export function splitAddresses(line: string): string[] {
  return line
    .split(/[,;\s،؛]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/** `Re: subject`, once. */
export function replySubject(subject: string): string {
  const s = subject.trim()
  return /^re:/i.test(s) ? s : `Re: ${s}`.trim()
}

export interface Draft {
  to: string
  subject: string
  body: string
  /** Reply all keeps the others on copy. */
  cc?: string
}

function stampText(iso: string | null | undefined): string {
  const d = iso ? new Date(iso) : null
  return d && !Number.isNaN(d.getTime()) ? new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(d) : ""
}

const party = (p: Party): string => (p.name.trim() ? `${p.name.trim()} <${p.addr}>` : p.addr)

/** The reply form's starting point: to the sender, "Re:" subject, the original quoted. */
export function replyDraft(m: Pick<MailMessage, "from" | "subject" | "body" | "date">): Draft {
  const quoted = m.body
    .split("\n")
    .map((l) => `> ${l}`)
    .join("\n")
  const head = [stampText(m.date), `${m.from.name || m.from.addr} wrote`].filter(Boolean).join(", ")
  return { to: m.from.addr, subject: replySubject(m.subject), body: `\n\n${head}:\n${quoted}` }
}

/** Reply to everyone: the sender in To, the other recipients on Cc, never the own address and never twice. */
export function replyAllDraft(m: Pick<MailMessage, "from" | "to" | "cc" | "subject" | "body" | "date">, own: string): Draft & { cc: string } {
  const me = own.trim().toLowerCase()
  const seen = new Set<string>([me])
  const pick = (list: string[]): string[] =>
    list.filter((a) => {
      const k = a.trim().toLowerCase()
      if (!k || seen.has(k)) return false
      seen.add(k)
      return true
    })
  const fromMe = m.from.addr.trim().toLowerCase() === me
  const to = pick(fromMe ? m.to.map((p) => p.addr) : [m.from.addr])
  const cc = pick([...(fromMe ? [] : m.to.map((p) => p.addr)), ...m.cc.map((p) => p.addr)])
  return { ...replyDraft(m), to: to.join(", "), cc: cc.join(", ") }
}

/** `Fwd: subject`, once. */
export function forwardSubject(subject: string): string {
  const s = subject.trim()
  return /^(fwd?|fw)\s*:/i.test(s) ? s : `Fwd: ${s}`.trim()
}

/** The forward form: nobody in To, "Fwd:" subject, a quoted header (From, Date, Subject, To, Cc) and the original text. */
export function forwardDraft(m: Pick<MailMessage, "from" | "to" | "cc" | "subject" | "body" | "date">): Draft {
  const lines = [
    "---------- Forwarded message ----------",
    `From: ${party(m.from)}`,
    stampText(m.date) && `Date: ${stampText(m.date)}`,
    `Subject: ${m.subject}`,
    m.to.length > 0 && `To: ${m.to.map(party).join(", ")}`,
    m.cc.length > 0 && `Cc: ${m.cc.map(party).join(", ")}`,
  ].filter(Boolean)
  return { to: "", subject: forwardSubject(m.subject), body: `\n\n${lines.join("\n")}\n\n${m.body}` }
}

/** A short date for a row: the time today, else the day. "" for none. */
export function whenShort(iso: string | null | undefined, now: number, lang: string): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  const today = new Date(now)
  const same = d.toDateString() === today.toDateString()
  const locale = lang === "ar" ? "ar-u-nu-latn" : "en"
  return new Intl.DateTimeFormat(locale, same ? { timeStyle: "short" } : { month: "short", day: "numeric" }).format(d)
}

/** "12 KB", "1.4 MB". */
export function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`
}

// ---- threads: group the list into conversations --------------------------------------------------

/** A subject without its reply and forward prefixes (Re:, Fwd:, ردّ:, إعادة توجيه:), lower-cased, spaces collapsed. */
export function normalizeSubject(subject: string): string {
  let s = subject.trim()
  for (;;) {
    const next = s.replace(/^\s*(re|fwd?|fw|رد|ردّ|رد على|إعادة توجيه|اعادة توجيه)\s*(\[\d+\])?\s*[:：]\s*/i, "")
    if (next === s) break
    s = next
  }
  return s.replace(/\s+/g, " ").trim().toLowerCase()
}

/** True when the subject starts with a reply or forward prefix. */
export function hasReplyPrefix(subject: string): boolean {
  return normalizeSubject(subject) !== subject.replace(/\s+/g, " ").trim().toLowerCase()
}

export interface Thread<T extends MailSummary = MailSummary> {
  /** Stable for the list: the newest message's uid. */
  key: number
  /** Newest first. */
  items: T[]
  /** The newest. */
  latest: T
  unread: number
  hasAttachments: boolean
}

function stamp(m: Pick<MailSummary, "date">): number {
  const t = m.date ? Date.parse(m.date) : Number.NaN
  return Number.isNaN(t) ? 0 : t
}

function newestFirst(a: MailSummary, b: MailSummary): number {
  return stamp(b) - stamp(a) || b.uid - a.uid
}

/**
 * Groups messages into conversations: two messages are one thread when one's Message-ID is the other's
 * In-Reply-To or in its References (a chain joins everything it touches). A reply that lost its headers
 * (its subject starts with Re:/Fwd: and it names no parent) joins the messages with the same normalized
 * subject. Newest conversation first.
 */
export function threads<T extends MailSummary>(items: T[]): Thread<T>[] {
  const parent = items.map((_, i) => i)
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  const union = (a: number, b: number) => {
    const ra = find(a)
    const rb = find(b)
    if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb)
  }
  const byId = new Map<string, number>()
  items.forEach((m, i) => {
    const ids = [m.messageId, m.inReplyTo, ...m.references].filter((x): x is string => !!x)
    for (const id of ids) {
      const seen = byId.get(id)
      if (seen === undefined) byId.set(id, i)
      else union(i, seen)
    }
  })
  const bySubject = new Map<string, number>()
  items.forEach((m, i) => {
    const key = normalizeSubject(m.subject)
    if (key) {
      const first = bySubject.get(key)
      if (first === undefined) bySubject.set(key, i)
      else if ((hasReplyPrefix(m.subject) && !m.inReplyTo && m.references.length === 0) || (hasReplyPrefix(items[first].subject) && !items[first].inReplyTo && items[first].references.length === 0)) union(i, first)
    }
  })
  const groups = new Map<number, T[]>()
  items.forEach((m, i) => {
    const r = find(i)
    groups.set(r, [...(groups.get(r) ?? []), m])
  })
  return [...groups.values()]
    .map((g) => {
      const sorted = [...g].sort(newestFirst)
      return {
        key: sorted[0].uid,
        items: sorted,
        latest: sorted[0],
        unread: sorted.filter((m) => !m.seen).length,
        hasAttachments: sorted.some((m) => m.hasAttachments),
      }
    })
    .sort((a, b) => newestFirst(a.latest, b.latest))
}

// ---- folders and the address bar ------------------------------------------------------------------

/** `hi` for hi@databayt.org: the `box` query parameter. */
export function boxOf(address: string): string {
  return address.split("@")[0] ?? address
}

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

/** A message row that remembers its mailbox and folder, so the reader acts on the right box. */
export type MailRow = MailSummary & { address: string; folder: string }

export const rowKey = (address: string, folder: string, uid: number): string => `${address}\u0000${folder}\u0000${uid}`

/** Page N of each mailbox's folder, merged newest first. `hasMore` when any of them has an older page. */
export function mergePages(parts: { address: string; folder: string; page: MailPage }[]): { items: MailRow[]; total: number; hasMore: boolean } {
  const items = parts.flatMap((p) => p.page.items.map((m): MailRow => ({ ...m, address: p.address, folder: p.folder })))
  items.sort((a, b) => newestFirst(a, b) || a.address.localeCompare(b.address))
  return { items, total: parts.reduce((n, p) => n + p.page.total, 0), hasMore: parts.some((p) => p.page.hasMore) }
}

/** Conversations of merged rows: grouped within a mailbox (uids repeat across mailboxes), newest first. */
export function threadsAcross(rows: MailRow[]): Thread<MailRow>[] {
  const byBox = new Map<string, MailRow[]>()
  for (const r of rows) byBox.set(`${r.address}\u0000${r.folder}`, [...(byBox.get(`${r.address}\u0000${r.folder}`) ?? []), r])
  return [...byBox.values()].flatMap((g) => threads(g)).sort((a, b) => newestFirst(a.latest, b.latest) || a.latest.address.localeCompare(b.latest.address))
}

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

/** The line under a list's title: "15,456 messages, 15,195 unread". */
export function countLine(total: number, unseen: number, lang: "ar" | "en"): string {
  const n = (v: number) => new Intl.NumberFormat(lang === "ar" ? "ar-u-nu-latn" : "en").format(v)
  return copy.countLine[lang].replace("{n}", n(total)).replace("{u}", n(unseen))
}

/** The folder a `folder` parameter names among the mailbox's folders; INBOX when absent or unknown. */
export function folderFromParam(param: string | null | undefined, folders: Pick<MailFolder, "name">[]): string {
  const p = (param ?? "").trim()
  return p && folders.some((f) => f.name === p) ? p : "INBOX"
}

/** The words for a folder: its role's name, else the server's label. */
export function folderLabel(f: MailFolder, lang: "ar" | "en"): string {
  const role = f.role === "other" ? null : copy[f.role]
  if (role) return role[lang]
  return f.label.split(/[/.]/).pop() || f.label
}

/** The server's name for the folder with a role. */
export function folderByRole(folders: MailFolder[], role: FolderRole): string | null {
  return folders.find((f) => f.role === role)?.name ?? null
}

/** The folder's role, `other` when unknown. */
export function roleOf(folders: MailFolder[], name: string): FolderRole {
  return folders.find((f) => f.name === name)?.role ?? (name === "INBOX" ? "inbox" : "other")
}

// ---- the reader's iframe --------------------------------------------------------------------------

const READER_CSS =
  "body{margin:0;padding:12px;font:15px/1.6 system-ui,-apple-system,'Segoe UI',sans-serif;color:#111;background:#fff;overflow-wrap:anywhere}" +
  "img{max-width:100%;height:auto}table{max-width:100%}a{color:#0b57d0}" +
  "blockquote{margin:0.5em 0;padding-inline-start:.75em;border-inline-start:3px solid #ddd;color:#555}pre{white-space:pre-wrap}"

/**
 * The document for `<iframe sandbox="" srcdoc>`: the cleaned HTML in a wrapper that picks its own
 * direction (`dir=auto`, so Arabic mail reads right to left), a CSP that forbids everything but the
 * message's own styles and images (remote ones only after the user asked), and links that open outside.
 */
export function readerDoc(cleanedHtml: string, opts: { allowRemote: boolean }): string {
  const img = opts.allowRemote ? "data: https: http:" : "data:"
  const csp = `default-src 'none'; img-src ${img}; style-src 'unsafe-inline'`
  return (
    `<!doctype html><html><head><meta charset="utf-8">` +
    `<meta http-equiv="Content-Security-Policy" content="${csp}">` +
    `<base target="_blank"><style>${READER_CSS}</style></head>` +
    `<body><div dir="auto">${cleanedHtml}</div></body></html>`
  )
}
