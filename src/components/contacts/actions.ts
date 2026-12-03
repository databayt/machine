// contacts — the TS face of rust.rs (IPC to the local Rust plugin). Empty outside the machine app.
// Errors are stable codes (see pure.ts errorText). No password goes through here: the mailbox's own
// login is read from the OS store by rust, where the mail feature keeps it.
import { invoke, isTauri } from "@tauri-apps/api/core"

import { SUGGEST_LIMIT } from "./config"
import type { Contact } from "./types"

/** Every contact of a mailbox. Served from memory while younger than ten minutes, unless `force`. */
export async function contactsList(address: string, force = false): Promise<Contact[]> {
  if (!isTauri()) return []
  return invoke<Contact[]>("plugin:contacts|list", { address, force })
}

/** Suggestions for a few typed letters, across every connected mailbox. Never rejects: no match is an empty list. */
export async function contactsSearch(query: string, limit: number = SUGGEST_LIMIT): Promise<Contact[]> {
  if (!isTauri() || !query.trim()) return []
  try {
    return await invoke<Contact[]>("plugin:contacts|search", { query, limit })
  } catch {
    return []
  }
}

/** Files `name <email>` in the mailbox's first writable address book (an address it holds is returned as it is). Rejects with a code. */
export async function contactsAdd(address: string, name: string, email: string): Promise<Contact> {
  return invoke<Contact>("plugin:contacts|add", { address, name, email })
}

/** Removes the contact's card from its address book, for everyone. Rejects with a code. */
export async function contactsRemove(c: Contact): Promise<void> {
  await invoke<void>("plugin:contacts|remove", { contact: c })
}
