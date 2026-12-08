// gate — the TS face of rust.rs (IPC to the local Rust plugin) and the one async step of the pipeline.
// Not server actions. Outside the machine app every read is empty and every write is a no-op.
import { invoke, isTauri } from "@tauri-apps/api/core"

import * as voice from "../voice/actions"
import { intentRead } from "../intent/actions.ts"
import { type PrepareInput, type Prepared, runPrepare } from "./prepare.ts"
import { EMPTY_VOCAB, sane } from "./pure.ts"
import { EMPTY_CATEGORIES, saneCategories } from "./task.ts"
import type { CategoryFile, GatePack, LedgerLine, Outcome, PoolEntry, Vocab } from "./types.ts"

const TTL_MS = 30_000
let vocabAt = 0
let vocabCache: Vocab = EMPTY_VOCAB
let packsAt = 0
let packsCache: GatePack[] = []
let categoriesAt = 0
let categoriesCache: CategoryFile = EMPTY_CATEGORIES

/** The learned vocabulary (empty defaults when the file is missing); cached for a moment, Rust re-reads on a changed file. */
export async function gateVocab(): Promise<Vocab> {
  if (!isTauri()) return EMPTY_VOCAB
  if (Date.now() - vocabAt < TTL_MS) return vocabCache
  try {
    vocabCache = sane(await invoke<Vocab>("plugin:gate|vocab"))
  } catch {
    vocabCache = EMPTY_VOCAB
  }
  vocabAt = Date.now()
  return vocabCache
}

/** The packs of the departments this machine may use, with their items and repos. */
export async function gatePacks(): Promise<GatePack[]> {
  if (!isTauri()) return []
  if (Date.now() - packsAt < TTL_MS * 4 && packsCache.length) return packsCache
  try {
    packsCache = await invoke<GatePack[]>("plugin:gate|packs")
  } catch {
    packsCache = []
  }
  packsAt = Date.now()
  return packsCache
}

/** The task category library (empty when missing or outside the app); cached for a moment. */
export async function gateCategories(): Promise<CategoryFile> {
  if (!isTauri()) return EMPTY_CATEGORIES
  if (Date.now() - categoriesAt < TTL_MS * 4 && categoriesCache.categories.length) return categoriesCache
  try {
    categoriesCache = saneCategories(await invoke<unknown>("plugin:gate|categories"))
  } catch {
    categoriesCache = EMPTY_CATEGORIES
  }
  categoriesAt = Date.now()
  return categoriesCache
}

/** Appends the prompt to the ledger; Rust stamps the time and the hash. Null when it could not (the send goes on). */
export async function gateRecord(line: LedgerLine): Promise<LedgerLine | null> {
  if (!isTauri()) return null
  try {
    return await invoke<LedgerLine>("plugin:gate|record", { line })
  } catch {
    return null
  }
}

/** How a prompt's run ended. Never throws. */
export async function gateFinish(
  id: string,
  outcome: Outcome,
  ms: number,
  sessionId: string | null = null,
  trace: unknown = null
): Promise<void> {
  if (!isTauri()) return
  try {
    await invoke("plugin:gate|finish", { id, outcome, ms: Math.max(0, Math.round(ms)), sessionId, trace })
  } catch {
    // the ledger is a record, not part of the run
  }
}

/** The person undid an autocorrect (`from` was changed to `to`). Local ledger only; never throws. */
export async function recordReject(from: string, to: string, source: "typed" | "voice" = "typed"): Promise<void> {
  if (!isTauri()) return
  try {
    await invoke("plugin:gate|record_reject", { from, to, source })
  } catch {
    // the ledger is a record, not part of the typing
  }
}

/** A dictated word was edited before the send. Local ledger only; never throws. */
export async function recordEdit(heard: string, sent: string, dept: string): Promise<void> {
  if (!isTauri()) return
  try {
    await invoke("plugin:gate|record_edit", { heard, sent, dept })
  } catch {
    // the ledger is a record, not part of the typing
  }
}

/** Pool entries that could complete `prefix` (candidates; `pool-pure.ts` ranks them). */
export async function gatePool(prefix: string, dept: string, limit = 200): Promise<PoolEntry[]> {
  if (!isTauri()) return []
  try {
    return await invoke<PoolEntry[]>("plugin:gate|pool", { prefix, dept, limit })
  } catch {
    return []
  }
}

/**
 * Reads the reply aloud through `speakReply` when the voice feature exports it; a build without it
 * is silent. The voice feature is owned elsewhere: this only looks the function up.
 */
export async function speakReplyIfAvailable(text: string, lang: "ar" | "en"): Promise<boolean> {
  const fn = (voice as unknown as Record<string, unknown>).speakReply
  if (typeof fn !== "function" || !text.trim()) return false
  try {
    await (fn as (t: string, l: string) => Promise<void>)(text, lang)
    return true
  } catch {
    return false
  }
}

export type { PrepareInput, Prepared } from "./prepare.ts"

/** The silent pipeline for one send, on the app's own reader and ledger. */
export const prepare = (i: PrepareInput): Promise<Prepared> => runPrepare(i, { packs: gatePacks, categories: gateCategories, read: intentRead, record: gateRecord })
