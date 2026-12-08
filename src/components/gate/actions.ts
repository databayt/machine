// gate — the TS face of rust.rs (IPC to the local Rust plugin) and the one async step of the pipeline.
// Not server actions. Outside the machine app every read is empty and every write is a no-op.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { SkillItem } from "../chat/keywords.ts"
import { rowTitle, splitReferences } from "../chat/attach.ts"
import { parseRefined } from "../chat/refine.ts"
import * as voice from "../voice/actions"
import { frontStage } from "../front/flow.ts"
import type { FrontOutcome, FrontSource } from "../front/types.ts"
import { EMPTY_VOCAB, alreadyFormula, enhance, newLine, packFor, runGate, sane, withText } from "./pure.ts"
import { EMPTY_CATEGORIES, buildTask, classify, saneCategories } from "./task.ts"
import type { CategoryFile, Gate, GatePack, GateSource, LedgerLine, Outcome, PoolEntry, Stages, TaskSpec, Vocab } from "./types.ts"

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

export interface PrepareInput {
  raw: string
  source: GateSource
  selectedDept: string
  repo: string | null
  /** Autocorrects the person undid this session ("from→to", lower or as typed): the gate must not redo them at send. */
  rejected?: ReadonlySet<string>
  lang: "ar" | "en"
  catalog: SkillItem[]
  hidden?: readonly string[]
  /**
   * `full`: a new chat's first message: score, route, refine when loose, enhance.
   * `record`: a reply, a filled formula or anything already shaped: corrected and recorded, nothing else changes.
   */
  mode: "full" | "record"
  /** In `record` mode: the route the send already runs on (kept in the ledger). */
  route?: string | null
  /** Runs the existing refine once: the refined text and the route ids it may name. Rejects on a refusal or a failure. */
  refine?: (text: string, dept: string) => Promise<string>
  /**
   * `full` only: who reads the first message when the gate left something open. Null or absent: nobody does, and the
   * send is exactly what it was before the front layer.
   */
  front?: FrontSource | null
  /** Whether a chat in this department may be offered the split card (its data is `own`). Only asked when a split is decided. */
  splitAllowed?: (dept: string) => Promise<boolean>
}

export interface Prepared {
  gate: Gate
  /** What the agent is asked. The person's bubble keeps `gate.raw`. */
  prompt: string
  /** The department to run in when the gate picked one other than the selected one, else null. */
  department: string | null
  /** The route id to run on (full mode), else null: the caller's route stands. */
  route: string | null
  plan: boolean
  pack: GatePack | null
  /** The ledger id, or null when the ledger could not be written. */
  id: string
  line: LedgerLine | null
  refined: boolean
  /** The structured task of this send (recorded, never shown). */
  task: TaskSpec
  /** What the front layer did: run on as today (with whatever it filled in), show an answer, or open the split card. Local only. */
  front: FrontOutcome
  /** Whole milliseconds per step; `refine` only when it ran; `record` is the ledger write (it is not on the ledger line itself). */
  stages: Stages & { record: number }
}

/** The vocabulary minus the dictionary fixes the person undid while typing ("from→to" keys, as `pairKey` writes them). */
export function withoutRejected<V extends { dictionary: Record<string, string> }>(vocab: V, rejected: ReadonlySet<string> | undefined): V {
  if (!rejected?.size) return vocab
  const dictionary: Record<string, string> = {}
  for (const [from, to] of Object.entries(vocab.dictionary)) {
    if (rejected.has(`${from}→${to}`) || rejected.has(`${from.toLowerCase()}→${to.toLowerCase()}`)) continue
    dictionary[from] = to
  }
  return { ...vocab, dictionary }
}

/** The silent pipeline for one send. Every failure along the way falls back to the plain text: a send is never lost to the gate. */
export async function prepare(i: PrepareInput): Promise<Prepared> {
  const t0 = performance.now()
  const [vocab, packs, categories] = await Promise.all([gateVocab(), gatePacks(), gateCategories()])
  const t1 = performance.now()
  // The references block is material, not the person's words: the gate scores and classifies the body only. The ledger keeps the
  // whole original as `raw` (its hash is unchanged) and the block goes back on the prompt as it was written.
  const split = splitReferences(i.raw)
  const block = split?.block ?? ""
  const attachments = split ? split.rows.map(rowTitle) : undefined
  const kept = withoutRejected(vocab, i.rejected)
  let gate = runGate({ raw: split?.body ?? i.raw, source: i.source, selectedDept: i.selectedDept, packs, vocab: kept, catalog: i.catalog, hidden: i.hidden, repo: i.repo })
  if (split) gate = { ...gate, raw: i.raw }
  const t2 = performance.now()
  const id = crypto.randomUUID()
  let prompt = gate.corrected + block
  let refined = false
  let refinedText: string | null = null
  let rewrittenBy: "refine" | "front" = "refine"
  let route: string | null = null
  let plan = false
  let department: string | null = null
  let pack = packFor(packs, gate.usedDept)
  let task: TaskSpec = buildTask(gate, { id, refined: null, categories, selectedDept: i.selectedDept, attachments })
  let refineMs: number | undefined
  let front: FrontOutcome = { kind: "run", note: null }
  let brief: string | null = null
  // Decided before the front layer may place a department: a loose text still gets its refine when no brief came back.
  const looseRefine = i.mode === "full" && gate.loose && !!i.refine && !alreadyFormula(gate.corrected)
  let t3 = performance.now()
  if (i.mode === "full") {
    // The front layer reads what the gate left open, once, and a loose text's brief is asked for in the same wait. The gate's own
    // department and formula stand; anything it cannot use leaves `front` as "run on" and the send is what it was.
    const f = await frontStage({
      gate,
      packs,
      original: split?.body ?? i.raw,
      hasRefs: !!split,
      wantBrief: looseRefine,
      lang: i.lang,
      source: i.front ?? null,
      rerun: (dept) => {
        const again = runGate({ raw: split?.body ?? i.raw, source: i.source, selectedDept: dept, packs, vocab: kept, catalog: i.catalog, hidden: i.hidden, repo: i.repo })
        return split ? { ...again, raw: i.raw } : again
      },
      splitAllowed: i.splitAllowed ?? (async () => false),
    })
    gate = f.gate
    pack = packFor(packs, gate.usedDept)
    front = f.kind === "run" ? { kind: "run", note: f.note } : f.kind === "answer" ? { kind: "answer", reply: f.reply, note: f.note } : { kind: "split", note: f.note }
    brief = f.kind === "run" ? f.brief : null
    task = buildTask(gate, { id, refined: null, categories, selectedDept: i.selectedDept, attachments })
    t3 = performance.now()
  }
  if (i.mode === "full" && front.kind !== "run") {
    // An answer or the split card: no agent runs, so nothing is refined or enhanced. The ledger still keeps the words.
    prompt = gate.corrected + block
  } else if (i.mode === "full") {
    let text = gate.corrected
    if (brief) {
      // The front layer's brief replaces the Sonnet refine: the person's own words are inside it.
      text = brief
      refined = true
      refinedText = brief
      rewrittenBy = "front"
    } else if (looseRefine && i.refine) {
      const r0 = performance.now()
      try {
        const out = parseRefined(await i.refine(text, gate.usedDept), pack?.routes.map((r) => r.id) ?? []).text
        if (out) {
          text = out
          refined = true
          refinedText = out
        }
      } catch {
        // a refusal or a failure: the unrefined text goes on
      }
      t3 = performance.now()
      refineMs = t3 - r0
    }
    // The line keeps the dictionary-corrected text; the refined brief only shapes what the agent is asked. Refine answers in the
    // pack's own five headings, so a refined brief is already a formula: it goes as it is (the pack's constraints and the gate's
    // context are appended by Rust's prompt assembly and the route line), with the references block after it.
    task = buildTask(gate, { id, refined: refinedText, categories, selectedDept: i.selectedDept, attachments, rewrittenBy })
    prompt = alreadyFormula(text) ? text + block : enhance(withText(gate, text), pack, i.lang, task, classify(gate.corrected, categories), split?.rows ?? [])
    route = gate.route
    plan = gate.mode === "plan"
    department = gate.dept && gate.dept !== i.selectedDept ? gate.dept : null
  } else {
    // A filled formula keeps its own words (the block is already in it); a reply is corrected.
    if (alreadyFormula(i.raw)) prompt = i.raw
    gate = { ...gate, dept: null, usedDept: i.selectedDept, route: i.route ?? null, mode: null, agent: null, lane: null, skills: [] }
  }
  // A reply or a filled formula is not a new task: no category, no assumptions (they would only be noise on the ledger).
  if (i.mode !== "full") task = { ...buildTask(gate, { id, refined: null, categories: EMPTY_CATEGORIES, selectedDept: i.selectedDept, attachments }), category: null, assumptions: [], missing: [] }
  const t4 = performance.now()
  const stages: Stages = {
    load: Math.round(t1 - t0),
    gate: Math.round(t2 - t1),
    ...(refineMs !== undefined ? { refine: Math.round(refineMs) } : {}),
    enhance: Math.round(t4 - t3),
  }
  const line = await gateRecord(newLine(gate, { id, enhanced: prompt, category: task.category?.id ?? null, assumptions: task.assumptions, refined, stages }))
  return { gate, prompt, department, route, plan, pack, id: line ? id : "", line, refined, task, front, stages: { ...stages, record: Math.round(performance.now() - t4) } }
}
