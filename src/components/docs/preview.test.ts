// node --test src/components/docs/preview.test.ts
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import type { FlowStep } from "./config.ts"
import { awareRows, awarenessOf, exampleOf, placeOf, previewInput, runPreview, STAGE_OF, STAGES, type PreviewDeps } from "./preview.ts"
import { CHAT_CHART } from "./stations/chat-chart.ts"
import type { PrepareInput, Prepared } from "../gate/prepare.ts"
import type { Gate, TaskSpec } from "../gate/types.ts"
import type { BoardSprint } from "../pack/types.ts"

const here = (p: string) => new URL(p, import.meta.url)

const gateLit = (over: Partial<Gate> = {}): Gate => ({
  source: "typed", raw: "", corrected: "", fixes: [], dept: null, usedDept: "tech", score: 0, margin: 0, why: [], route: "plan", mode: "plan", agent: "tech", lane: "judge",
  skills: [], repo: null, workRepo: null, repoNamed: null, formula: null, sub: null, loose: false, act: false, scores: {}, ...over,
})

/** What Rust's preview answers for a sentence, in the shape of its answer. */
function answer(i: PrepareInput): Prepared {
  const corrected = i.raw.replace("promt", "prompt")
  const gate = gateLit({ raw: i.raw, corrected, fixes: i.raw.includes("promt") ? [{ from: "promt", to: "prompt" }] : [], usedDept: i.selectedDept, workRepo: i.repo, loose: i.raw.split(/\s+/).length < 3 })
  const task: TaskSpec = {
    version: 1, id: "", original: gate.raw, corrected: gate.corrected, refined: null, formula: { id: null, by: "pack" },
    sources: [{ kind: "typed", authority: "explicit" }], department: { id: gate.usedDept, sub: null, by: "selected" }, repo: { working: gate.workRepo, named: null, mismatch: false },
    category: { id: "debugging", version: 2 }, assumptions: [], missing: [{ id: "symptom", label: "what fails and how it shows" }], act: false,
  }
  return {
    gate, prompt: `## Task\n${corrected}\n`, department: null, route: null, plan: false, pack: null, id: "", line: null, refined: false, task,
    front: { kind: "run", note: null }, stages: { load: 0, gate: 0, enhance: 0, record: 0 }, intentLane: { id: "fix", choices: [] }, laneScores: [{ id: "fix", score: 2 }], filled: ["where"],
  }
}

/** Deps that keep every input they are handed; there is no `record`, `refine` or `front` among them. */
function deps(): PreviewDeps & { inputs: PrepareInput[] } {
  const inputs: PrepareInput[] = []
  return { inputs, prepare: async (i) => (inputs.push(i), answer(i)) }
}

const env = { dept: "tech", repo: "machine", lang: "en" as const }

test("a preview shows the typed words, the correction, what was understood and the request", async () => {
  const p = await runPreview("fix the promt page", env, deps())
  assert.equal(p.typed, "fix the promt page")
  assert.equal(p.corrected, "fix the prompt page")
  assert.deepEqual(p.fixes, [{ from: "promt", to: "prompt" }])
  assert.deepEqual([p.understood?.dept, p.understood?.repo, p.understood?.category, p.understood?.filled], ["tech", "machine", "debugging", ["where"]])
  assert.deepEqual(p.understood?.missing, [{ id: "symptom", label: "what fails and how it shows" }])
  assert.deepEqual([p.understood?.lane, p.understood?.laneScores, p.understood?.deptScores], ["fix", { fix: 2 }, {}])
  assert.match(p.request, /## Task\nfix the prompt page\n/)
})

test("one call, in preview mode: the input names no refine, no front layer and no private flag, and the mode is full", async () => {
  const d = deps()
  await runPreview("fix the promt page", env, d)
  assert.equal(d.inputs.length, 1)
  const i = previewInput("fix the page", env)
  assert.deepEqual(d.inputs[0], previewInput("fix the promt page", env))
  assert.equal(i.mode, "full")
  assert.equal(i.preview, true)
  assert.equal(i.refine, undefined)
  assert.equal(i.front ?? null, null)
  assert.equal(i.private, undefined)
})

test("the module reaches no store, ledger or model: it imports no actions and names none", () => {
  const src = readFileSync(here("./preview.ts"), "utf8")
  const imports = src.split("\n").filter((l) => /^import /.test(l))
  for (const l of imports) assert.doesNotMatch(l.replace(/^.*from\s+/, ""), /actions|ledger|voice|ondevice|invoke|tauri/i, l)
  assert.doesNotMatch(src, /gateRecord|gateFinish|recordReject|recordEdit|currentFront|frontCall|invoke\(/)
})

test("outside the app (the gate rejects) the preview is the plain words, and it still returns", async () => {
  const d = deps()
  d.prepare = async () => {
    throw new Error("not in the app")
  }
  const p = await runPreview("fix the promt page", env, d)
  assert.equal(p.understood, null)
  assert.equal(p.corrected, "fix the promt page")
  assert.equal(p.request, "fix the promt page")
})

test("a gate that read nothing (no filled list) is the plain send: nothing is understood", async () => {
  const d = deps()
  d.prepare = async (i) => ({ ...answer(i), filled: null })
  const p = await runPreview("fix the page", env, d)
  assert.equal(p.understood, null)
  assert.match(p.request, /fix the page/)
})

// ---- the cards ---------------------------------------------------------------------------------------------------------------------

function cards(steps: FlowStep[], into: string[] = []): string[] {
  for (const s of steps) {
    into.push(s.text.en)
    for (const b of s.branches ?? []) cards(b.steps, into)
  }
  return into
}

test("every card of the Chat chart belongs to a stage of the message, and none is left over", () => {
  const all = CHAT_CHART.flatMap((p) => cards(p.steps))
  const known = new Set(["before", "after", ...STAGES.map((s) => s.id)])
  for (const c of all) {
    assert.ok(STAGE_OF[c], `no stage for the card "${c}"`)
    assert.ok(known.has(STAGE_OF[c]), `"${c}" has an unknown place ${STAGE_OF[c]}`)
    assert.equal(placeOf(c), STAGE_OF[c])
  }
  for (const k of Object.keys(STAGE_OF)) assert.ok(all.includes(k), `"${k}" is in the table but is no card`)
})

test("the part this step added is marked, and only that one; every stage has both languages", () => {
  assert.deepEqual(STAGES.filter((s) => s.added).map((s) => s.id), ["awareness"])
  assert.equal(STAGE_OF["The work starts"], "awareness")
  for (const s of STAGES) assert.ok(s.name.en && s.name.ar && s.note.en && s.note.ar && /[؀-ۿ]/.test(s.name.ar), s.id)
})

// ---- awareness ---------------------------------------------------------------------------------------------------------------------

const sprint = (over: Partial<BoardSprint["tasks"][number]> = {}): BoardSprint => ({
  number: 12, title: "s12", start: "2026-12-01", end: "2026-12-11", goal: { en: "Launch the school", ar: "إطلاق المدرسة" },
  tasks: [{ id: "t1", title: "Secret client onboarding", formula: null, issue: "databayt/hogwarts#77", owner: "me", points: 3, due: "2026-12-10", state: "open", private: true, ...over }],
})
const at = new Date(2026, 11, 8, 10)
const facts = { login: "me", sprint: sprint(), team: null }

test("awareness: the sprint, and a private task by its number only", () => {
  const rows = awareRows(awarenessOf("fix the page", env, facts, at), "en")
  assert.equal(rows.find((r) => r.kind === "sprint")?.text, "Sprint 12, 3 days left: Launch the school")
  const task = rows.find((r) => r.kind === "task")!
  assert.match(task.text, /databayt\/hogwarts#77/)
  assert.doesNotMatch(JSON.stringify(rows), /Secret client onboarding/)
})

test("awareness: an open task shows its title, in Arabic the sprint line is Arabic, and a sprint that is over shows nothing", () => {
  const open = { ...facts, sprint: sprint({ private: false, title: "Fix the login" }) }
  assert.match(awareRows(awarenessOf("hello", env, open, at), "en").find((r) => r.kind === "task")!.text, /Fix the login/)
  assert.match(awareRows(awarenessOf("hello", { ...env, lang: "ar" }, open, at), "ar")[0].text, /السبرنت 12/)
  assert.deepEqual(awareRows(awarenessOf("hello", env, { ...facts, sprint: { ...sprint(), end: "2026-12-01" } }, at), "en"), [])
})

test("the example outside the app is in both languages and its Arabic is Arabic", () => {
  for (const l of ["en", "ar"] as const) {
    const e = exampleOf(l)
    assert.ok(e.preview.typed !== e.preview.corrected && e.preview.fixes.length === 1 && e.rows.length >= 2)
  }
  assert.match(exampleOf("ar").preview.typed, /[؀-ۿ]/)
  assert.doesNotMatch(exampleOf("en").preview.typed, /[؀-ۿ]/)
})
