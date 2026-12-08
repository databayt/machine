// gate — the one silent pipeline of a send, with its inputs handed in (`prepare` in actions.ts binds them to the app's IPC).
// Pure but for the clock and the ids: no React, no IPC of its own (node --test src/components/gate/actions.test.ts).
import type { SkillItem } from "../chat/keywords.ts"
import { rowTitle, splitReferences } from "../chat/attach.ts"
import { parseRefined } from "../chat/refine.ts"
import { frontStage } from "../front/flow.ts"
import type { FrontOutcome, FrontSource } from "../front/types.ts"
import { livePicks, requestOf } from "../intent/pure.ts"
import type { IntentPick, IntentReading, IntentRequest } from "../intent/types.ts"
import { alreadyFormula, enhance, newLine, packFor, withText } from "./pure.ts"
import { categoryOf, settleTask } from "./task.ts"
import type { CategoryFile, Gate, GatePack, GateSource, LedgerLine, Stages, TaskSpec } from "./types.ts"

/** What a send reads and writes: the packs and categories, Rust's reader, and the ledger. */
export interface PrepareIO {
  packs: () => Promise<GatePack[]>
  categories: () => Promise<CategoryFile>
  /** Rejects when Rust refuses the text, or outside the app. */
  read: (request: IntentRequest) => Promise<IntentReading>
  /** Null when the ledger could not be written (the send goes on). */
  record: (line: LedgerLine) => Promise<LedgerLine | null>
}

export interface PrepareInput {
  raw: string
  source: GateSource
  selectedDept: string
  repo: string | null
  /** Autocorrects the person undid this session ("from→to", lower or as typed): the gate must not redo them at send. */
  rejected?: ReadonlySet<string>
  lang: "ar" | "en"
  /** Kept for the callers: Rust reads the catalog itself, with the same scope. */
  catalog: SkillItem[]
  hidden?: readonly string[]
  /** What the person picked from the home box's options: they count while their words are still in the text. */
  picks?: readonly IntentPick[]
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

/** What the gate says when Rust could not read the text: the plain words, the selected department, nothing placed, nothing missing. */
function plainGate(raw: string, corrected: string, i: Pick<PrepareInput, "source" | "selectedDept" | "repo">): Gate {
  return {
    source: i.source,
    raw,
    corrected,
    fixes: [],
    dept: null,
    usedDept: i.selectedDept,
    score: 0,
    margin: 0,
    why: [],
    route: null,
    mode: null,
    agent: null,
    lane: null,
    skills: [],
    repo: i.repo,
    workRepo: i.repo || null,
    repoNamed: null,
    formula: null,
    sub: null,
    // Nothing was read, so nothing is asked of the front layer or the refine: the send is the person's words as they are.
    loose: false,
    act: false,
    scores: {},
  }
}

function plainTask(g: Gate, id: string, attachments: string[]): TaskSpec {
  return {
    version: 1,
    id,
    original: g.raw,
    corrected: g.corrected,
    refined: null,
    sources: [{ kind: g.source, authority: "explicit" }, { kind: "department", value: g.usedDept, authority: "selected" }, ...attachments.map((value) => ({ kind: "attachment" as const, value, authority: "provided" as const }))],
    department: { id: g.usedDept, sub: null, by: "selected" },
    repo: { working: g.workRepo, named: null, mismatch: false },
    category: null,
    formula: { id: null, by: "pack" },
    assumptions: [],
    missing: [],
    act: false,
  }
}

/** The silent pipeline for one send. Every failure along the way falls back to the plain text: a send is never lost to the gate. */
export async function runPrepare(i: PrepareInput, io: PrepareIO): Promise<Prepared> {
  const t0 = performance.now()
  const [packs, categories] = await Promise.all([io.packs(), io.categories()])
  const t1 = performance.now()
  // The references block is material, not the person's words: the gate scores and classifies the body only. The ledger keeps the
  // whole original as `raw` (its hash is unchanged) and the block goes back on the prompt as it was written.
  const split = splitReferences(i.raw)
  const block = split?.block ?? ""
  const body = split?.body ?? i.raw
  const attachments = split ? split.rows.map(rowTitle) : undefined
  const id = crypto.randomUUID()
  const picks = i.picks ?? []
  // One reader, Rust's, for the gate, the task and the front layer's rerun. A refusal (or no app) is null, never an error.
  const read = async (dept: string, over: { refined?: string | null; rewrittenBy?: "refine" | "front" } = {}): Promise<IntentReading | null> => {
    try {
      return await io.read(
        requestOf({ text: body, source: i.source, selectedDept: dept, repo: i.repo, hidden: [...(i.hidden ?? [])], rejected: [...(i.rejected ?? [])], attachments: attachments ?? [], picks: [...picks], id, ...over }),
      )
    } catch {
      return null
    }
  }
  const whole = (r: IntentReading): Gate => (split ? { ...r.gate, raw: i.raw } : r.gate)
  const first = await read(i.selectedDept)
  let gate: Gate = first ? whole(first) : plainGate(i.raw, body, i)
  let task0: TaskSpec = first ? first.task : plainTask(gate, id, attachments ?? [])
  const t2 = performance.now()
  let prompt = gate.corrected + block
  let refined = false
  let refinedText: string | null = null
  let rewrittenBy: "refine" | "front" = "refine"
  let route: string | null = null
  let plan = false
  let department: string | null = null
  let pack = packFor(packs, gate.usedDept)
  let task: TaskSpec = settleTask(task0, gate)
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
      original: body,
      hasRefs: !!split,
      wantBrief: looseRefine,
      lang: i.lang,
      // Nothing was read: there is nothing for the front layer to complete.
      source: first ? (i.front ?? null) : null,
      rerun: async (dept) => {
        const again = await read(dept)
        if (!again) throw new Error("unreadable")
        return whole(again)
      },
      splitAllowed: i.splitAllowed ?? (async () => false),
    })
    const placed = f.gate.usedDept !== gate.usedDept
    gate = f.gate
    pack = packFor(packs, gate.usedDept)
    front = f.kind === "run" ? { kind: "run", note: f.note } : f.kind === "answer" ? { kind: "answer", reply: f.reply, note: f.note } : { kind: "split", note: f.note }
    brief = f.kind === "run" ? f.brief : null
    // A department the front layer placed has its own formula and sub: the task is read again with it.
    if (placed) {
      const again = await read(gate.usedDept)
      if (again) task0 = again.task
    }
    task = settleTask(task0, gate)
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
    if (refinedText) {
      // The task is read again from the gate as it stands now, with the rewrite on it (the department the front layer placed stays).
      const again = await read(gate.usedDept, { refined: refinedText, rewrittenBy })
      task = settleTask(again ? again.task : { ...task, refined: refinedText }, gate)
    }
    prompt = alreadyFormula(text) ? text + block : enhance(withText(gate, text), pack, i.lang, task, categoryOf(task, categories), split?.rows ?? [], livePicks(picks, [body, gate.corrected]).map((p) => p.slot))
    route = gate.route
    plan = gate.mode === "plan"
    department = gate.dept && gate.dept !== i.selectedDept ? gate.dept : null
  } else {
    // A filled formula keeps its own words (the block is already in it); a reply is corrected.
    if (alreadyFormula(i.raw)) prompt = i.raw
    gate = { ...gate, dept: null, usedDept: i.selectedDept, route: i.route ?? null, mode: null, agent: null, lane: null, skills: [] }
  }
  // A reply or a filled formula is not a new task: no category, no assumptions (they would only be noise on the ledger).
  if (i.mode !== "full") task = { ...settleTask(task0, gate), category: null, assumptions: [], missing: [] }
  const t4 = performance.now()
  const stages: Stages = {
    load: Math.round(t1 - t0),
    gate: Math.round(t2 - t1),
    ...(refineMs !== undefined ? { refine: Math.round(refineMs) } : {}),
    enhance: Math.round(t4 - t3),
  }
  const line = await io.record(newLine(gate, { id, enhanced: prompt, category: task.category?.id ?? null, assumptions: task.assumptions, refined, stages }))
  return { gate, prompt, department, route, plan, pack, id: line ? id : "", line, refined, task, front, stages: { ...stages, record: Math.round(performance.now() - t4) } }
}
