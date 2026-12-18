// voice — the TS face of actions_read.rs: the read-aloud test set. Not server actions.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { ReadSet } from "./types"

/** The sixty sentences and which are recorded. Null outside the app. */
export async function readList(): Promise<ReadSet | null> {
  if (!isTauri()) return null
  return invoke<ReadSet>("plugin:voice|voice_read_list")
}

/** Saves a take of sentence `id`, in place of the one before. Rust refuses one that is silent, too short or too long. */
export async function readSave(id: string, pcm: Float32Array, sampleRate: number): Promise<ReadSet> {
  const body = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength)
  return invoke<ReadSet>("plugin:voice|voice_read_save", body, { headers: { "x-rate": String(sampleRate), "x-id": id } })
}

export async function readEdit(id: string, text: string): Promise<ReadSet> {
  return invoke<ReadSet>("plugin:voice|voice_read_edit", { id, text })
}

export async function readClip(id: string): Promise<ArrayBuffer> {
  return invoke<ArrayBuffer>("plugin:voice|voice_read_clip", { id })
}

export async function readLock(): Promise<ReadSet> {
  return invoke<ReadSet>("plugin:voice|voice_read_lock")
}
