// files — the TS face of rust.rs. Local IPC only: outside the machine app there is no disk to read.
import { invoke, isTauri } from "@tauri-apps/api/core"

import { shared } from "@/lib/once"

import type { ContentKind, EntryKind, FileData, FileEntry, PathMatch, Root } from "./types"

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

// ---- "@" tags in the chat box ----

/** What a typed "@query" completes to. `base` is the selected repo's name, or null. Empty outside the app. */
export async function completePaths(query: string, base: string | null): Promise<PathMatch[]> {
  if (!isTauri()) return []
  return invoke<PathMatch[]>("plugin:files|complete", { query, base })
}

/** The tags that exist, in the order given (null for one that does not); at most 20. Empty outside the app. */
export async function resolveTags(tags: string[], base: string | null): Promise<(PathMatch | null)[]> {
  if (!isTauri() || !tags.length) return []
  return invoke<(PathMatch | null)[]>("plugin:files|tags", { tags: tags.slice(0, 20), base })
}

/**
 * A place the "@" menu may go inside: Home, the disk, a cloud drive that is present (`drive`, `icloud`, `archive`).
 * Local until the generated type exists (the Rust side's `plugin:files|sources`).
 */
export interface SourceInfo {
  id: string
  name: string
  kind: "disk" | "cloud"
}

/** The sources on this computer; null when the command is missing (an older app) or outside the app. */
export async function sources(): Promise<SourceInfo[] | null> {
  if (!isTauri()) return null
  return shared("files:sources", 30_000, () => invoke<SourceInfo[]>("plugin:files|sources")).catch(() => null)
}
