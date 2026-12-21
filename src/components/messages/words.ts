// messages — the words and the Intl text of the page: error words, a sender's name, a short date, the line under a list's
// title, a folder's name. No React, no Tauri: node --test src/components/messages/words.test.ts
import { copy, type ErrorCode, type Text } from "./config.ts"
import type { MailFolder, Party } from "./types.ts"

/** Codes rust added after config.ts's list (config.ts is another file's; fold these in there when it is next touched). */
const moreErrors = {
  // Seen as SMTP 535 while the same password still reads the mailbox: the host has the account's sending shut, not a typo.
  send_password: { en: "This mailbox can't send yet: the mail host refused it. Reading still works.", ar: "لا يمكن الإرسال من هذا البريد بعد: رفضه مزوّد البريد. القراءة تعمل." },
  // The draft being sent is not the one that was opened: nothing was sent.
  draft_changed: { en: "This draft changed on the server. Nothing was sent: close it and open it again.", ar: "تغيّرت هذه المسودة على الخادم. لم يُرسل شيء: أغلقها وافتحها من جديد." },
} satisfies Record<string, Text>

/** The words for an error from rust. Anything unknown is the general failure; a password is never in it. */
export function errorText(err: unknown): Text {
  const code = typeof err === "string" ? err : err instanceof Error ? err.message : ""
  if (code in moreErrors) return moreErrors[code as keyof typeof moreErrors]
  return code in copy.errors ? copy.errors[code as ErrorCode] : copy.errors.failed
}

/** The code itself, for the places that branch on it (a bad password keeps the connect form open). */
export function errorCode(err: unknown): string {
  const code = typeof err === "string" ? err : err instanceof Error ? err.message : ""
  return code in copy.errors || code in moreErrors ? code : "failed"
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

/** The date a draft quotes as the viewer reads it: medium date, short time, in their zone. "" for none. */
export function stampText(iso: string | null | undefined): string {
  const d = iso ? new Date(iso) : null
  return d && !Number.isNaN(d.getTime()) ? new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(d) : ""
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

/** The line under a list's title: "15,456 messages, 15,195 unread". */
export function countLine(total: number, unseen: number, lang: "ar" | "en"): string {
  const n = (v: number) => new Intl.NumberFormat(lang === "ar" ? "ar-u-nu-latn" : "en").format(v)
  return copy.countLine[lang].replace("{n}", n(total)).replace("{u}", n(unseen))
}

/** The words for a folder: its role's name, else the server's label. */
export function folderLabel(f: MailFolder, lang: "ar" | "en"): string {
  const role = f.role === "other" ? null : copy[f.role]
  if (role) return role[lang]
  return f.label.split(/[/.]/).pop() || f.label
}

/** What the form says after a send. A message sent from a draft also says what became of the draft: the mail is out either way. */
export function sentNotice(done: { filed: boolean; draftKept: boolean }, fromDraft: boolean): Text {
  const filed = done.filed ? copy.sentOk : copy.notFiled
  if (!fromDraft) return filed
  const draft = done.draftKept ? copy.draftKept : copy.draftGone
  // "Sent." and "Sent. The draft ..." already say it; only a missing copy in Sent adds its line.
  return done.filed ? draft : { en: `${copy.notFiled.en} ${draft.en}`, ar: `${copy.notFiled.ar} ${draft.ar}` }
}
