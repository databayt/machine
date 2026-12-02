// notes — the TS face of rust.rs (IPC to the local Rust plugin). Empty outside the machine app.
// The notes are Markdown files in a folder on this computer; rust syncs them with kun.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { NoteFile, SyncReport } from "./types"

export async function notesDir(): Promise<string> {
  return invoke<string>("plugin:notes|dir")
}

/** Every note, newest first. */
export async function notesList(): Promise<NoteFile[]> {
  if (!isTauri()) return []
  return invoke<NoteFile[]>("plugin:notes|list")
}

/** A note's raw text, front matter included. */
export async function notesRead(path: string): Promise<string> {
  return invoke<string>("plugin:notes|read", { path })
}

/** Saves a note's whole text (rust writes it atomically and syncs soon). */
export async function notesWrite(path: string, body: string): Promise<NoteFile> {
  return invoke<NoteFile>("plugin:notes|write", { path, body })
}

/** A new note named from `title`, optionally tied to a message (its Message-ID) or a calendar event (its UID). */
export async function notesCreate(args: { title: string; mail: string | null; event: string | null }): Promise<NoteFile> {
  return invoke<NoteFile>("plugin:notes|create", args)
}

export async function notesRemove(path: string): Promise<void> {
  await invoke("plugin:notes|remove", { path })
}

/** The notes tied to a message or an event. */
export async function notesLinked(args: { mail: string | null; event: string | null }): Promise<NoteFile[]> {
  if (!isTauri()) return []
  return invoke<NoteFile[]>("plugin:notes|linked", args)
}

export async function notesSync(): Promise<SyncReport> {
  return invoke<SyncReport>("plugin:notes|sync")
}
