// mail — the TS face of rust.rs (IPC to the local Rust plugin). Null/empty outside the machine app.
// Errors are stable codes (see pure.ts errorText). A password goes in, never comes back.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { Folder, MailAccount, MailMessage, MailPage, SendOutcome } from "./types"

export async function mailAccounts(): Promise<MailAccount[]> {
  if (!isTauri()) return []
  return invoke<MailAccount[]>("plugin:mail|accounts")
}

/** Checks the password by logging in, then keeps it in the OS credential store. Rejects with a code. */
export async function mailConnect(address: string, password: string): Promise<void> {
  await invoke("plugin:mail|connect", { address, password })
}

export async function mailDisconnect(address: string): Promise<void> {
  await invoke("plugin:mail|disconnect", { address })
}

/** One page (50) of a folder, newest first. */
export async function mailList(address: string, folder: Folder, page: number): Promise<MailPage> {
  return invoke<MailPage>("plugin:mail|list", { address, folder, page })
}

/** One message as text; marks it read. */
export async function mailRead(address: string, folder: Folder, uid: number): Promise<MailMessage> {
  return invoke<MailMessage>("plugin:mail|read", { address, folder, uid })
}

export async function mailSend(args: {
  address: string
  to: string[]
  cc: string[]
  subject: string
  body: string
  inReplyTo?: number
}): Promise<SendOutcome> {
  return invoke<SendOutcome>("plugin:mail|send", {
    address: args.address,
    to: args.to,
    cc: args.cc,
    subject: args.subject,
    body: args.body,
    inReplyTo: args.inReplyTo ?? null,
  })
}

/** Unseen mail across the connected mailboxes; 0 outside the app or on any failure. */
export async function mailUnread(): Promise<number> {
  if (!isTauri()) return 0
  try {
    return await invoke<number>("plugin:mail|unread")
  } catch {
    return 0
  }
}
