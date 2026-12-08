// node --test src/components/gate/actions.test.ts
// `prepare` with a fake of the app's IPC: the reader is Rust's, so these tests answer `plugin:intent|read` themselves and check
// what `prepare` asks it and what it makes of the answer. (What Rust answers is held by intent/rust_test.rs.)
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { REF_HEAD } from "../chat/attach.ts"
import type { FrontAsk, FrontReply, FrontSource } from "../front/types.ts"
import type { IntentReading, IntentRequest } from "../intent/types.ts"
import { runPrepare, type PrepareInput } from "./prepare.ts"
import type { Gate, GatePack, LedgerLine, TaskSpec } from "./types.ts"

const here = (p: string) => new URL(p, import.meta.url)
const PACKS: GatePack[] = JSON.parse(readFileSync(here("packs.fixture.json"), "utf8"))
const CATS = JSON.parse(readFileSync(here("categories.fixture.json"), "utf8"))

const gateLit = (over: Partial<Gate> = {}): Gate => ({
  source: "typed", raw: "", corrected: "", fixes: [], dept: null, usedDept: "tech", score: 0, margin: 0, why: [], route: "plan", mode: "plan", agent: "tech", lane: "judge",
  skills: [], repo: null, workRepo: null, repoNamed: null, formula: null, sub: null, loose: false, act: false, scores: {}, ...over,
})

/** What Rust would answer for a request, in the shape of its answer: the text corrected, the department it was given standing unless the words decide. */
function answer(r: IntentRequest, over: Partial<Gate> = {}): IntentReading {
  const words = r.text.trim().split(/\s+/).filter(Boolean).length
  const gate = gateLit({ raw: r.text, corrected: r.text.replace("promt", "prompt"), usedDept: r.selectedDept, loose: words < 3, workRepo: r.repo, ...over })
  const by = gate.dept === null ? "selected" : "words"
  const task: TaskSpec = {
    version: 1, id: r.id, original: gate.raw, corrected: gate.corrected, refined: r.refined, formula: { id: gate.formula, by: "pack" },
    sources: [{ kind: gate.source, authority: "explicit" }, { kind: "department", value: gate.usedDept, authority: gate.dept === null ? "selected" : "inferred" }, ...r.attachments.map((value) => ({ kind: "attachment" as const, value, authority: "provided" as const }))],
    department: { id: gate.usedDept, sub: gate.sub, by }, repo: { working: gate.workRepo, named: null, mismatch: false },
    category: { id: "debugging", version: 2 },
    assumptions: [...(gate.dept === null ? [`The department is ${gate.usedDept}, the one picked by hand, because the words did not decide`] : []), ...(r.refined ? ["The request was rewritten by refine before it was sent"] : [])],
    missing: [{ id: "symptom", label: "what fails and how it shows (error text, page, steps)" }], act: false,
  }
  return { gate, task, next: null, filled: [], ready: true }
}

let reads: IntentRequest[] = []
let reader: (r: IntentRequest) => IntentReading = (r) => answer(r)
let records: LedgerLine[] = []

let live = true
const io = {
  packs: async () => PACKS,
  categories: async () => CATS,
  read: async (r: IntentRequest) => {
    if (!live) throw new Error("not in the app")
    reads.push(r)
    return reader(r)
  },
  record: async (line: LedgerLine) => (records.push(line), line),
}
const prepare = (i: PrepareInput) => runPrepare(i, io)
const app = () => void (live = true)
const outside = () => void (live = false)

const base = (over: Partial<PrepareInput> = {}): PrepareInput => ({ raw: "fix the promt page", source: "typed", selectedDept: "tech", repo: null, lang: "en", catalog: [], mode: "full", ...over })
const reset = () => {
  reads = []
  records = []
  reader = (r) => answer(r)
}

test("outside the app the send goes on: the plain words, the selected department, no category, nothing missing", async () => {
  outside()
  reset()
  const p = await prepare(base())
  assert.equal(p.gate.corrected, "fix the promt page")
  assert.deepEqual([p.gate.dept, p.gate.usedDept, p.department, p.route, p.plan, p.refined], [null, "tech", null, null, false, false])
  assert.equal(p.task.category, null)
  assert.deepEqual(p.task.missing, [])
  assert.deepEqual(p.task.assumptions, ["The department is tech, the one picked by hand, because the words did not decide"])
  assert.match(p.prompt, /^## Task\nfix the promt page\n/)
  assert.equal(p.front.kind, "run")
  assert.equal(reads.length, 0)
})

test("Rust refusing the text is the same: the plain send, and it is still recorded", async () => {
  app()
  reset()
  reader = () => {
    throw new Error("the text is too long")
  }
  const p = await prepare(base({ raw: "fix the promt page" }))
  assert.equal(p.gate.corrected, "fix the promt page")
  assert.equal(p.task.category, null)
  assert.deepEqual(p.task.missing, [])
  assert.match(p.prompt, /## Task\nfix the promt page\n/)
  assert.equal(records.length, 1)
  assert.equal(records[0]!.raw, "fix the promt page")
  assert.equal(p.id, records[0]!.id)
})

test("record mode with no reader: the text is not corrected, the department is the selected one", async () => {
  app()
  reset()
  reader = () => {
    throw new Error("no")
  }
  const p = await prepare(base({ mode: "record", route: "plan" }))
  assert.equal(p.prompt, "fix the promt page")
  assert.deepEqual([p.gate.route, p.gate.usedDept, p.task.category, p.task.assumptions], ["plan", "tech", null, []])
})

test("full mode: one read of the body, the references split off, the task and the prompt come from Rust's answer", async () => {
  app()
  reset()
  const block = `\n\n${REF_HEAD}\n- shot.png — /tmp/shot.png`
  const raw = `fix the promt page${block}`
  const p = await prepare(
    base({ raw, rejected: new Set(["a→b"]), hidden: ["build"], repo: "machine", picks: [{ slot: "where", value: "in machine" }], source: "voice" }),
  )
  assert.equal(reads.length, 1)
  const r = reads[0]!
  assert.deepEqual([r.text, r.source, r.selectedDept, r.repo, r.hidden, r.rejected, r.attachments, r.refined, r.rewrittenBy], ["fix the promt page", "voice", "tech", "machine", ["build"], ["a→b"], ["shot.png"], null, null])
  assert.deepEqual(r.picks, [{ slot: "where", value: "in machine" }])
  assert.ok(r.id && r.skipped.length === 0)
  // the person's whole words stay on the gate and the task; the corrected body leads the prompt
  assert.equal(p.gate.raw, raw)
  assert.equal(p.task.original, raw)
  assert.equal(p.task.id, r.id)
  assert.match(p.prompt, /## Task\nfix the prompt page\n/)
  assert.match(p.prompt, /shot\.png/)
  assert.match(p.prompt, /- Missing: what fails and how it shows/)
  assert.equal(p.route, "plan")
  assert.equal(p.plan, true)
  assert.equal(p.line?.category, "debugging")
  assert.equal(p.id, r.id)
  assert.ok(p.stages.gate >= 0 && p.stages.load >= 0 && p.stages.record >= 0)
})

test("a department the front layer placed is read again, and its task says the words placed it", async () => {
  app()
  reset()
  const front: FrontSource = {
    name: "fake",
    async call(ask: FrontAsk): Promise<FrontReply> {
      return ask.op === "decide" ? { ok: true, op: "decide", decision: { kind: "delegate", dept: "sales", route: null, reply: "" }, ms: 1 } : { ok: false, reason: "off", ms: 0 }
    },
  }
  const p = await prepare(base({ raw: "can you help me with something about the quarter", front }))
  // the first read, the front layer's rerun with the department it chose, and the task read once more with it
  assert.deepEqual(reads.map((r) => r.selectedDept), ["tech", "sales", "sales"])
  assert.equal(p.gate.dept, "sales")
  assert.equal(p.gate.usedDept, "sales")
  assert.equal(p.department, "sales")
  assert.deepEqual(p.task.department, { id: "sales", sub: null, by: "words" })
  assert.equal(p.task.assumptions.some((a) => a.includes("picked by hand")), false)
  assert.deepEqual(p.task.sources.find((s) => s.kind === "department"), { kind: "department", value: "sales", authority: "inferred" })
  assert.equal(p.front.kind, "run")
})

test("a front layer that is refused its rerun leaves the gate as it was, and the send goes on", async () => {
  app()
  reset()
  reader = (r) => {
    if (r.selectedDept === "sales") throw new Error("no")
    return answer(r)
  }
  const front: FrontSource = { name: "fake", call: async () => ({ ok: true, op: "decide", decision: { kind: "delegate", dept: "sales", route: null, reply: "" }, ms: 1 }) }
  const p = await prepare(base({ raw: "can you help me with something about the quarter", front }))
  assert.equal(p.gate.dept, null)
  assert.equal(p.gate.usedDept, "tech")
  assert.equal(p.department, null)
  assert.equal(p.front.kind, "run")
  assert.equal(p.front.note?.reason, "unreadable")
})

test("a refined text reads the task again with the rewrite on it, from the gate as it stands", async () => {
  app()
  reset()
  const p = await prepare(base({ raw: "fix", refine: async () => "## Task\nFix the login page\n\n## Context\nx\n\n## References\n\n## Constraints\n\n## Deliverable\n" }))
  assert.equal(p.refined, true)
  const again = reads.at(-1)!
  assert.deepEqual([again.refined?.startsWith("## Task"), again.rewrittenBy, again.selectedDept], [true, "refine", "tech"])
  assert.equal(p.task.refined, again.refined)
  assert.ok(p.task.assumptions.some((a) => a.includes("refine")))
  assert.match(p.prompt, /^## Task\nFix the login page/)
})

test("a reply or a filled formula is corrected and recorded: no category, no assumptions, the selected department", async () => {
  app()
  reset()
  const p = await prepare(base({ mode: "record", route: "plan", raw: "yes do the promt page" }))
  assert.equal(reads.length, 1)
  assert.equal(p.prompt, "yes do the prompt page")
  assert.deepEqual([p.gate.dept, p.gate.usedDept, p.gate.route, p.gate.mode, p.gate.skills], [null, "tech", "plan", null, []])
  assert.equal(p.task.category, null)
  assert.deepEqual([p.task.assumptions, p.task.missing], [[], []])
  assert.deepEqual(p.task.department, { id: "tech", sub: null, by: "selected" })
  const formula = "## Task\nDo x\n\n## Context\ny"
  assert.equal((await prepare(base({ mode: "record", raw: formula }))).prompt, formula)
})
