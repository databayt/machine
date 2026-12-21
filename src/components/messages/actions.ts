// mail — the TS face of mod.rs (IPC to the local Rust plugin). Null/empty outside the machine app.
// Errors are stable codes (see words.ts errorText). A password goes in, never comes back.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { AccountSettings, CachedPage, Draft, DraftKind, EditDraft, FolderCount, FolderRole, MailAccount, MailFolder, MailMessage, MailPage, MailSettings, Merged, Picked, Replace, SendOutcome, TriageItem } from "./types"

export async function mailAccounts(): Promise<MailAccount[]> {
  if (!isTauri()) return []
  return invoke<MailAccount[]>("plugin:messages|accounts")
}

/** Checks the password by logging in, then keeps it in the OS credential store. Rejects with a code. */
export async function mailConnect(address: string, password: string): Promise<void> {
  await invoke("plugin:messages|connect", { address, password })
}

export async function mailDisconnect(address: string): Promise<void> {
  await invoke("plugin:messages|disconnect", { address })
}

/** Every folder of a mailbox, INBOX first. */
export async function mailFolders(address: string): Promise<MailFolder[]> {
  return invoke<MailFolder[]>("plugin:messages|folders", { address })
}

/** Total and unseen per folder of a mailbox (IMAP STATUS), for the mailbox pane. */
export async function mailCounts(address: string): Promise<FolderCount[]> {
  return invoke<FolderCount[]>("plugin:messages|counts", { address })
}

/** One page (50) of a folder, newest first. `query` is the search box (from: to: subject: has:attachment after: before: and words). */
export async function mailList(address: string, folder: string, page: number, query?: string): Promise<MailPage> {
  return invoke<MailPage>("plugin:messages|list", { address, folder, page, query: query?.trim() || null })
}

/** The pages `mailList` answered, merged newest first with their conversations (rust groups and orders them). */
export async function mailMerge(parts: { address: string; folder: string; page: MailPage }[]): Promise<Merged> {
  return invoke<Merged>("plugin:messages|merge", { parts })
}

/** The compose form's start for a reply, a reply to all or a forward. `stamp` is the message's date as the viewer reads it. */
export async function mailDraft(kind: DraftKind, message: MailMessage, own: string, stamp: string): Promise<Draft> {
  return invoke<Draft>("plugin:messages|draft", { kind, message, own, stamp })
}

/** A message of a Drafts folder as the composer's start, with the `replace` that names it on the server. It is not marked read. */
export async function mailDraftEdit(address: string, folder: string, uid: number): Promise<EditDraft> {
  return invoke<EditDraft>("plugin:messages|draft_edit", { address, folder, uid })
}

/** What the mail triage file says about the messages; empty outside the app, or where the file is missing. */
export async function mailTriage(): Promise<TriageItem[]> {
  if (!isTauri()) return []
  try {
    return await invoke<TriageItem[]>("plugin:messages|triage_items")
  } catch {
    return []
  }
}

/** One message: text, cleaned HTML, attachments; marks it read unless `peek`. Remote images stay blocked unless `allowRemote`. */
export async function mailRead(address: string, folder: string, uid: number, allowRemote = false, peek = false): Promise<MailMessage> {
  return invoke<MailMessage>("plugin:messages|read", { address, folder, uid, allowRemote, peek })
}

/** What disk holds for a folder (page 0, and the folders and counts when saved), at once; null when never saved or outside the app. */
export async function mailCached(address: string, folder: string): Promise<CachedPage | null> {
  if (!isTauri()) return null
  try {
    return await invoke<CachedPage | null>("plugin:messages|cached", { address, folder })
  } catch {
    return null
  }
}

/** Both mailboxes' sending settings (From name, signature) and whether each is connected. */
export async function mailSettingsGet(): Promise<AccountSettings[]> {
  if (!isTauri()) return []
  return invoke<AccountSettings[]>("plugin:messages|settings_get")
}

/** Keeps one mailbox's settings (rust cleans the signature HTML); resolves with what was kept. */
export async function mailSettingsSet(address: string, settings: MailSettings): Promise<MailSettings> {
  return invoke<MailSettings>("plugin:messages|settings_set", { address, settings })
}

export async function mailSetSeen(address: string, folder: string, uid: number, seen: boolean): Promise<void> {
  await invoke("plugin:messages|set_seen", { address, folder, uid, seen })
}

/** Moves a message to the folder with this role (trash, archive, junk, inbox). */
export async function mailMove(address: string, folder: string, uid: number, to: FolderRole): Promise<void> {
  await invoke("plugin:messages|move_to", { address, folder, uid, to })
}

/** Deletes for good: the page offers it inside Trash only. */
export async function mailDelete(address: string, folder: string, uid: number): Promise<void> {
  await invoke("plugin:messages|delete", { address, folder, uid })
}

/** Saves one attachment to Downloads (rust writes the file); resolves with its path. */
export async function mailDownload(address: string, folder: string, uid: number, part: number): Promise<string> {
  return invoke<string>("plugin:messages|download", { address, folder, uid, part })
}

/** Opens the file picker (rust side); the files chosen, or none when cancelled. */
export async function mailAttachPick(): Promise<Picked[]> {
  return invoke<Picked[]>("plugin:messages|attach_pick")
}

export async function mailSend(args: {
  address: string
  to: string[]
  cc: string[]
  /** Blind copies (envelope only). */
  bcc?: string[]
  replyTo?: string
  subject: string
  body: string
  /** The rich body; rust cleans it and sends it with `body` as the plain-text alternative. */
  html?: string
  inReplyTo?: number
  inReplyFolder?: string
  /** Paths from `mailAttachPick`. */
  attachments?: string[]
  /** The server draft this message is sent from: rust deletes it after the send, when it is still that draft. */
  replace?: Replace
}): Promise<SendOutcome> {
  return invoke<SendOutcome>("plugin:messages|send", {
    address: args.address,
    to: args.to,
    cc: args.cc,
    bcc: args.bcc ?? [],
    replyTo: args.replyTo ?? null,
    subject: args.subject,
    body: args.body,
    html: args.html ?? null,
    inReplyTo: args.inReplyTo ?? null,
    inReplyFolder: args.inReplyFolder ?? null,
    attachments: args.attachments ?? [],
    replace: args.replace ?? null,
  })
}

/** Grants or renews (true) or ends (false) the lease that keeps `unread://live` flowing; no payload. */
export async function mailUnreadWatch(on: boolean): Promise<void> {
  if (isTauri()) await invoke<void>("plugin:messages|unread_watch", { on })
}

/** Unseen mail across the connected mailboxes; 0 outside the app or on any failure. */
export async function mailUnread(): Promise<number> {
  if (!isTauri()) return 0
  try {
    return await invoke<number>("plugin:messages|unread")
  } catch {
    return 0
  }
}
