// gate — the TS face of mod.rs (IPC to the local Rust plugin) and the one async step of the pipeline.
// Not server actions. Outside the machine app every read is empty and every write is a no-op.
import { invoke, isTauri } from "@tauri-apps/api/core"

import * as voice from "../voice/actions"
import { type PrepareInput, type Prepared, type PrepareStep, type PrepareWire, runPrepare } from "./prepare.ts"
import { EMPTY_VOCAB } from "./pure.ts"
import { realWords } from "../spell/actions"
import { hasRealWords, setRealWords } from "./spell-fix.ts"
import { EMPTY_CATEGORIES, saneCategories } from "./task.ts"
import type { CategoryFile, GatePack, LaneChoice, Outcome, PoolEntry, RecentRun, Vocab } from "./types.ts"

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
    // The words come first: with no list yet, the fixer would change ordinary words.
    if (!hasRealWords()) setRealWords(await realWords())
    vocabCache = await invoke<Vocab>("plugin:gate|vocab")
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

/** The person moved a message to another department: the reader remembers it, on this computer only. Never throws. */
export async function recordMove(text: string, from: string, to: string): Promise<void> {
  if (!isTauri()) return
  try {
    await invoke("plugin:gate|record_move", { text, from, to })
  } catch {
    // too short or too long to teach anything: the chat still moves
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

/** The last runs with a trace, newest first (Docs' chat network). They stay on this computer. Empty outside the app. */
export async function recentTraces(): Promise<RecentRun[]> {
  if (!isTauri()) return []
  return invoke<RecentRun[]>("plugin:gate|recent_traces")
}

/** Every intent lane with the model and effort kun's table gives it, before any choice saved in Settings. Empty outside the app. */
export async function intentLanes(): Promise<LaneChoice[]> {
  if (!isTauri()) return []
  return invoke<LaneChoice[]>("plugin:gate|intent_lanes")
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

const prepareCall = (input: PrepareWire): Promise<PrepareStep> => invoke<PrepareStep>("plugin:gate|prepare", { input })

/** The silent pipeline for one send: one call to Rust, plus one more for each reader it needs the page to ask. */
export const prepare = (i: PrepareInput): Promise<Prepared> => runPrepare(i, prepareCall)
