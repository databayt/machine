// node --test src/components/intent/parity.test.ts
// The page keeps three pieces of the reader because they run inside a keystroke (tokenize, correct and matchSkills, the
// autocorrect and the underline); the rest is Rust's (intent/read.rs). parity.fixture.json holds what the page's reader answered
// for every case: the cases were recorded from the page's reader at commit cf6cfd7, by scripts/intent-cases.mjs, which went with
// that reader. Rust's parity test makes its own answers equal to the recorded ones; this test makes the page's three equal to them.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { matchSkills, tokenize, type SkillItem } from "../chat/keywords.ts"
import { correct } from "../gate/pure.ts"
import { settleTask } from "../gate/task.ts"
import type { Gate, TaskSpec, Vocab } from "../gate/types.ts"

interface Case {
  in: { raw: string; source: string; selectedDept: string; repo: string | null; hidden: string[]; attachments: string[]; learned: boolean }
  gate: Gate
  task: TaskSpec
  tokens: unknown
  correct: unknown
  skills: unknown
}
const here = (p: string) => new URL(p, import.meta.url)
const FIXTURE: { vocab: Vocab; catalog: SkillItem[]; cases: Case[] } = JSON.parse(readFileSync(here("parity.fixture.json"), "utf8"))
const json = <T,>(v: T): unknown => JSON.parse(JSON.stringify(v))

test("the fixture holds the cases the Rust reader is held to", () => {
  assert.ok(FIXTURE.cases.length >= 500, `${FIXTURE.cases.length} cases`)
  assert.equal(new Set(FIXTURE.cases.map((c) => c.in.raw)).size, FIXTURE.cases.length, "every text once")
  assert.ok(FIXTURE.cases.some((c) => /[؀-ۿ]/.test(c.in.raw)) && FIXTURE.cases.some((c) => c.in.learned) && FIXTURE.cases.some((c) => !c.in.learned))
})

test("tokenize equals the tokens of every case", () => {
  for (const c of FIXTURE.cases) assert.deepEqual(json(tokenize(c.in.raw)), c.tokens, c.in.raw)
})

test("correct equals the correct field of every case (with the fixture's learned vocabulary)", () => {
  for (const c of FIXTURE.cases) assert.deepEqual(json(correct(c.in.raw, FIXTURE.vocab)), c.correct, c.in.raw)
})

test("matchSkills equals the skills of every case", () => {
  for (const c of FIXTURE.cases) assert.deepEqual(json(matchSkills(c.in.raw, FIXTURE.catalog, c.in.selectedDept, c.in.hidden)), c.skills, c.in.raw)
})

test("settleTask leaves a task as the reader made it when its gate is the one it was read with", () => {
  for (const c of FIXTURE.cases) assert.deepEqual(settleTask(c.task, c.gate), c.task, c.in.raw)
})

test("settleTask puts the gate's own department on the task: a department the words decided is not a hand-picked one", () => {
  const open = FIXTURE.cases.find((c) => c.gate.dept === null && c.task.assumptions.some((a) => a.includes("picked by hand")))!
  const placed = settleTask(open.task, { ...open.gate, dept: "sales", usedDept: "sales" })
  assert.deepEqual(placed.department, { id: "sales", sub: open.task.department.sub, by: "words" })
  assert.ok(!placed.assumptions.some((a) => a.includes("picked by hand")))
  assert.deepEqual(placed.sources.find((s) => s.kind === "department"), { kind: "department", value: "sales", authority: "inferred" })
  const back = settleTask(placed, { ...open.gate })
  assert.deepEqual(back, open.task, "and back again")
  const whole = settleTask(open.task, { ...open.gate, raw: `${open.gate.raw}\n\nReferences` })
  assert.equal(whole.original, `${open.gate.raw}\n\nReferences`)
  assert.equal(whole.corrected, open.gate.corrected)
})

// ---- the labelled prompts: Rust's parity test holds the departments, these checks keep the data honest ----------------

interface Labelled {
  labelled: { text: string; dept: string | null }[]
  holdout: { text: string; dept: string }[]
}
const LABELS: Labelled = JSON.parse(readFileSync(here("labelled.fixture.json"), "utf8"))

test("labelled.fixture.json: 50+ prompts across all 8 departments, English and Arabic, every one a parity case", () => {
  const texts = new Set(FIXTURE.cases.map((c) => c.in.raw))
  const ar = (t: string) => /[؀-ۿ]/.test(t)
  assert.ok(LABELS.labelled.length >= 50)
  assert.equal(new Set(LABELS.labelled.map((l) => l.dept).filter(Boolean)).size, 8)
  assert.ok(LABELS.labelled.filter((l) => ar(l.text)).length >= 10)
  assert.ok(LABELS.labelled.filter((l) => !ar(l.text)).length >= 35)
  assert.equal(LABELS.holdout.length, 24)
  assert.equal(new Set(LABELS.holdout.map((l) => l.dept)).size, 8)
  for (const d of new Set(LABELS.holdout.map((l) => l.dept))) assert.ok(LABELS.holdout.some((l) => l.dept === d && ar(l.text)), `${d} has an Arabic hold-out prompt`)
  for (const l of [...LABELS.labelled, ...LABELS.holdout]) assert.ok(texts.has(l.text), `not a parity case: ${l.text}`)
})

test("the labelled prompts the learned reader placed in the fixture agree with their labels at 90% or more", () => {
  const byText = new Map(FIXTURE.cases.map((c) => [c.in.raw, c]))
  const learned = LABELS.labelled.map((l) => ({ l, c: byText.get(l.text)! })).filter(({ c }) => c.in.learned)
  assert.ok(learned.length >= 20, `${learned.length} learned cases`)
  const right = learned.filter(({ l, c }) => c.gate.dept === l.dept).length
  assert.ok(right / learned.length >= 0.9, `${right}/${learned.length}`)
  // the honestly ambiguous ones are never forced, learned or not
  for (const l of LABELS.labelled) if (l.dept === null && !byText.get(l.text)!.in.learned) assert.equal(byText.get(l.text)!.gate.dept, null, l.text)
})

test("the category cases are parity cases, and the recorded categories agree with the labels at 90% or more", () => {
  const cases: { text: string; category: string }[] = JSON.parse(readFileSync(here("../gate/categories.cases.json"), "utf8"))
  const byText = new Map(FIXTURE.cases.map((c) => [c.in.raw, c]))
  for (const c of cases) assert.ok(byText.has(c.text), `not a parity case: ${c.text}`)
  const right = cases.filter((c) => byText.get(c.text)!.task.category?.id === c.category).length
  assert.ok(right / cases.length >= 0.9, `${right}/${cases.length}`)
})
