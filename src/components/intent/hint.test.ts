// node --test src/components/intent/hint.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { REF_HEAD } from "../chat/attach.ts"
import type { Gate, TaskSpec } from "../gate/types.ts"
import { EMPTY_HINT_STATE, readHint, type HintEnv, type HintIO, type HintState } from "./hint.ts"
import type { IntentNext, IntentOption, IntentOptionsRequest, IntentReading, IntentRequest } from "./types.ts"

const ENV: HintEnv = { selectedDept: "tech", repo: null, hidden: [], rejected: [], fallback: "general" }
const opt = (value: string): IntentOption => ({ value, label: value, insert: `in ${value}`, replace: 0 })
const where: IntentNext = { id: "where", label: { en: "where it goes (repo, page or file)", ar: "مكانه (المستودع أو الصفحة أو الملف)" }, required: true, kind: "place" }
const symptom: IntentNext = { id: "symptom", label: { en: "what fails and how it shows", ar: "ما الذي يفشل وكيف يظهر" }, required: true, kind: "text" }
const reading = (next: IntentNext | null, over: { formula?: string | null; category?: string | null } = {}): IntentReading => ({
  gate: { formula: over.formula ?? null } as Gate,
  task: { category: over.category === null ? null : { id: over.category ?? "implementation", version: 1 } } as TaskSpec,
  next,
  filled: [],
  ready: !next,
})

/** A fake Rust: answers by what it is given, and remembers every call. */
function io(read: (r: IntentRequest) => IntentReading, options: (r: IntentOptionsRequest) => IntentOption[] = () => []): HintIO & { reads: IntentRequest[]; asked: IntentOptionsRequest[] } {
  const reads: IntentRequest[] = []
  const asked: IntentOptionsRequest[] = []
  return { reads, asked, read: async (r) => (reads.push(r), read(r)), options: async (r) => (asked.push(r), options(r)) }
}

test("a place: the grey words, the options, and what Rust was asked", async () => {
  const fake = io(() => reading(where), () => [opt("hogwarts"), opt("mkan")])
  const { hint } = await readHint("add a button", { ...ENV, repo: "machine", hidden: ["build"], rejected: ["a→b"] }, { ...EMPTY_HINT_STATE, picks: [{ slot: "x", value: "y" }] }, fake)
  assert.equal(hint?.slot, "where")
  assert.equal(hint?.label, "where it goes (repo, page or file)")
  assert.deepEqual(hint?.options.map((o) => o.value), ["hogwarts", "mkan"])
  assert.equal(fake.reads[0]!.text, "add a button")
  assert.deepEqual([fake.reads[0]!.selectedDept, fake.reads[0]!.repo, fake.reads[0]!.hidden, fake.reads[0]!.rejected, fake.reads[0]!.picks, fake.reads[0]!.attachments, fake.reads[0]!.refined], ["tech", "machine", ["build"], ["a→b"], [{ slot: "x", value: "y" }], [], null])
  assert.equal(fake.asked[0]!.slot, "where")
})

test("Arabic letters give the Arabic words", async () => {
  const { hint } = await readHint("أضف زر", ENV, EMPTY_HINT_STATE, io(() => reading(where)))
  assert.equal(hint?.label, where.label.ar)
})

test("an optional detail shows its options and no grey words", async () => {
  const hint = (await readHint("add a button", ENV, EMPTY_HINT_STATE, io(() => reading({ ...where, required: false, kind: "choice" }), () => [opt("small")]))).hint
  assert.equal(hint?.label, null)
  assert.deepEqual(hint?.options.map((o) => o.value), ["small"])
})

test("options come cleaned: three at most, no repeats", async () => {
  const fake = io(() => reading(where), () => [opt("a"), opt("a"), opt("b"), opt("c"), opt("d")])
  assert.deepEqual((await readHint("add a button", ENV, EMPTY_HINT_STATE, fake)).hint?.options.map((o) => o.value), ["a", "b", "c"])
})

test("no hint when there is no formula and the category is the fallback, null, or nothing is missing", async () => {
  assert.equal((await readHint("add a button", ENV, EMPTY_HINT_STATE, io(() => reading(where, { category: "general" })))).hint, null)
  assert.equal((await readHint("add a button", ENV, EMPTY_HINT_STATE, io(() => reading(where, { category: null })))).hint, null)
  assert.equal((await readHint("add a button", ENV, EMPTY_HINT_STATE, io(() => reading(null)))).hint, null)
  // a formula that matched is enough, whatever the category says
  assert.equal((await readHint("add a button", ENV, EMPTY_HINT_STATE, io(() => reading(where, { category: "general", formula: "tech.page.add" })))).hint?.slot, "where")
  // with no fallback in the file, any category is real
  assert.equal((await readHint("add a button", { ...ENV, fallback: null }, EMPTY_HINT_STATE, io(() => reading(where, { category: "general" })))).hint?.slot, "where")
})

test("a draft not worth reading is never sent to Rust", async () => {
  const fake = io(() => reading(where))
  for (const text of ["", "fix it", "/fix the login page now", "## Task\nadd a button now", `add a button ${"x ".repeat(400)}`]) assert.equal((await readHint(text, ENV, EMPTY_HINT_STATE, fake)).hint, null, text)
  assert.equal(fake.reads.length, 0)
})

test("the references block is split off and its rows are the attachments", async () => {
  const fake = io(() => reading(where))
  await readHint(`add a button\n\n${REF_HEAD}\n- a.tsx — /tmp/a.tsx`, ENV, EMPTY_HINT_STATE, fake)
  assert.equal(fake.reads[0]!.text.trim(), "add a button")
  assert.deepEqual(fake.reads[0]!.attachments, ["a.tsx"])
})

test("a refusal, or Rust gone, is no hint and the state stands", async () => {
  const state: HintState = { ...EMPTY_HINT_STATE, skipped: ["x"] }
  const bad: HintIO = { read: async () => Promise.reject(new Error("no")), options: async () => [] }
  const out = await readHint("add a button", ENV, state, bad)
  assert.equal(out.hint, null)
  assert.equal(out.state, state)
  const noOptions: HintIO = { read: async () => reading(where), options: async () => Promise.reject(new Error("no")) }
  assert.equal((await readHint("add a button", ENV, state, noOptions)).hint, null)
})

test("the first answer can be empty while the source warms: the hint carries a retry that asks again", async () => {
  let n = 0
  const fake = io(() => reading(where), () => (n++ === 0 ? [] : [opt("hogwarts")]))
  const { hint } = await readHint("add a button", ENV, EMPTY_HINT_STATE, fake)
  assert.deepEqual(hint?.options, [])
  assert.deepEqual((await hint!.retry!()).map((o) => o.value), ["hogwarts"])
  assert.equal(fake.asked.length, 2)
})

test("free text has no options and no retry, and is passed over after three more words", async () => {
  const fake = io((r) => reading(r.skipped.includes("symptom") ? where : symptom))
  const first = await readHint("fix the login", ENV, EMPTY_HINT_STATE, fake)
  assert.equal(first.hint?.slot, "symptom")
  assert.equal(first.hint?.label, symptom.label.en)
  assert.deepEqual(first.hint?.options, [])
  assert.equal(first.hint?.retry, undefined)
  assert.equal(fake.asked.length, 0)
  assert.deepEqual(first.state.free, { slot: "symptom", text: "fix the login" })
  // two more words: still asked, and the words stay where they were first shown
  const two = await readHint("fix the login it shows", ENV, first.state, fake)
  assert.equal(two.hint?.slot, "symptom")
  assert.deepEqual(two.state.free, { slot: "symptom", text: "fix the login" })
  // three more: passed over, the next detail is asked in the same pause
  const three = await readHint("fix the login it shows an", ENV, two.state, fake)
  assert.equal(three.hint?.slot, "where")
  assert.deepEqual(three.state.skipped, ["symptom"])
  assert.equal(three.state.free, null)
  assert.deepEqual(fake.reads.at(-1)!.skipped, ["symptom"])
})

test("an optional free-text detail shows nothing", async () => {
  const out = await readHint("fix the login", ENV, EMPTY_HINT_STATE, io(() => reading({ ...symptom, required: false })))
  assert.equal(out.hint, null)
})

test("a skipped detail is sent as skipped", async () => {
  const fake = io(() => reading(where))
  await readHint("add a button", ENV, { ...EMPTY_HINT_STATE, skipped: ["audience"] }, fake)
  assert.deepEqual(fake.reads[0]!.skipped, ["audience"])
})
