// mail — the TS face of mod.rs (IPC to the local Rust plugin). Null/empty outside the machine app.
// Errors are stable codes (see words.ts errorText). A password goes in, never comes back.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { Draft, DraftKind, FolderCount, FolderRole, MailAccount, MailFolder, MailMessage, MailPage, Merged, Picked, SendOutcome } from "./types"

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

/** One message: text, cleaned HTML, attachments; marks it read. Remote images stay blocked unless `allowRemote`. */
export async function mailRead(address: string, folder: string, uid: number, allowRemote = false): Promise<MailMessage> {
  return invoke<MailMessage>("plugin:messages|read", { address, folder, uid, allowRemote })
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
  subject: string
  body: string
  inReplyTo?: number
  inReplyFolder?: string
  /** Paths from `mailAttachPick`. */
  attachments?: string[]
}): Promise<SendOutcome> {
  return invoke<SendOutcome>("plugin:messages|send", {
    address: args.address,
    to: args.to,
    cc: args.cc,
    subject: args.subject,
    body: args.body,
    inReplyTo: args.inReplyTo ?? null,
    inReplyFolder: args.inReplyFolder ?? null,
    attachments: args.attachments ?? [],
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
