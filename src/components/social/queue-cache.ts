// social — the Queue's last answer, kept so the tab opens with posts on the first paint: in memory for this session and in
// localStorage for the next one. The live read replaces it quietly. `prefetchQueue` starts the two reads before the tab is opened
// (the gear calls it when Marketing or Social is picked, and on pointer-enter of the Queue tab).
import { isTauri } from "@tauri-apps/api/core"

import { socialDrafts, socialQueue } from "./actions"
import type { AnsweredDraft, QueuedVariant } from "./types"

export type QueueSnap = { drafts: AnsweredDraft[]; variants: QueuedVariant[] }

const KEY = "kun.social.queue"
const isSnap = (v: unknown): v is QueueSnap => !!v && typeof v === "object" && Array.isArray((v as QueueSnap).drafts) && Array.isArray((v as QueueSnap).variants)

function read(): QueueSnap | null {
  try {
    const v: unknown = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "null")
    return isSnap(v) ? v : null
  } catch {
    return null
  }
}

let mem: QueueSnap | null = read()
export const cachedQueue = (): QueueSnap | null => mem

export function storeQueue(snap: QueueSnap) {
  mem = snap
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(snap))
  } catch {
    /* full or private: the memory copy stays */
  }
}

/** Both reads, stored. Rejects with the reason like the reads do. */
export async function fetchQueue(): Promise<QueueSnap> {
  const [drafts, variants] = await Promise.all([socialDrafts(), socialQueue()])
  const snap = { drafts, variants }
  storeQueue(snap)
  return snap
}

let warming: Promise<unknown> | null = null
/** Starts the reads now (inside the app only); a second call within a few seconds shares the first. Never throws. */
export function prefetchQueue(): void {
  if (!isTauri() || warming) return
  warming = fetchQueue().catch(() => null)
  void warming.finally(() => setTimeout(() => (warming = null), 5000))
}
