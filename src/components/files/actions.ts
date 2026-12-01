// files — the TS face of rust.rs. Local IPC only: outside the machine app there is no disk to read.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { ContentKind, EntryKind, FileData, FileEntry, Root } from "./types"

export type { ContentKind, EntryKind, FileData, FileEntry, Root }

/** `.claude` and `repos`, as they exist on this computer. */
export async function roots(): Promise<Root[]> {
  if (!isTauri()) return []
  return invoke<Root[]>("plugin:files|roots")
}

/** A folder's entries, folders first. Rejects with a sentence when the path is outside the sandbox. */
export async function list(path: string): Promise<FileEntry[]> {
  return invoke<FileEntry[]>("plugin:files|list", { path })
}

/** A file's content: text (up to 1 MB), an image as base64, or binary with only its size. */
export async function read(path: string): Promise<FileData> {
  return invoke<FileData>("plugin:files|read", { path })
}

/** Shows the path in Finder (the OS's file manager). */
export async function reveal(path: string): Promise<void> {
  return invoke<void>("plugin:files|reveal", { path })
}

/** `<dir>/<name>`, with the separator the dir already uses. */
export function join(dir: string, name: string): string {
  const sep = dir.includes("\\") && !dir.includes("/") ? "\\" : "/"
  return dir.endsWith(sep) ? dir + name : dir + sep + name
}
