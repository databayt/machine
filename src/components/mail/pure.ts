// mail — pure helpers (no React, no Tauri): node --test src/components/mail/pure.test.ts
import { copy, MAILBOXES, type ErrorCode, type Text } from "./config.ts"
import type { MailMessage, Party } from "./types.ts"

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

/** The reply form's starting point: to the sender, "Re:" subject, the original quoted. */
export function replyDraft(m: Pick<MailMessage, "from" | "subject" | "body" | "date">): { to: string; subject: string; body: string } {
  const quoted = m.body
    .split("\n")
    .map((l) => `> ${l}`)
    .join("\n")
  const d = m.date ? new Date(m.date) : null
  const when =
    d && !Number.isNaN(d.getTime())
      ? new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(d)
      : ""
  const head = [when, `${m.from.name || m.from.addr} wrote`].filter(Boolean).join(", ")
  return { to: m.from.addr, subject: replySubject(m.subject), body: `\n\n${head}:\n${quoted}` }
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
