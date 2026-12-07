// node --test src/components/intent/pure.test.ts
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { REF_HEAD } from "../chat/attach.ts"
import { EMPTY_VOCAB, runGate } from "../gate/pure.ts"
import { buildTask, saneCategories } from "../gate/task.ts"
import type { GatePack } from "../gate/types.ts"
import { MAX_CHARS, hintLabel, predict, type PredictInput } from "./pure.ts"

const PACKS: GatePack[] = JSON.parse(readFileSync(new URL("../gate/packs.fixture.json", import.meta.url), "utf8"))
const CATS = saneCategories(JSON.parse(readFileSync(new URL("../gate/categories.fixture.json", import.meta.url), "utf8")))

const input = (over: Partial<PredictInput> = {}): PredictInput => ({ packs: PACKS, categories: CATS, vocab: EMPTY_VOCAB, catalog: [], selectedDept: "tech", repo: null, ...over })

test("English: the next missing piece after 'add a button' is where it goes", () => {
  const p = predict("add a button", input())
  assert.equal(p?.intent.spec.category?.id, "implementation")
  assert.equal(p?.intent.status, "draft")
  assert.equal(p?.missing?.id, "where")
  assert.equal(p?.missing?.label.en, "where it goes (repo, page or file)")
  assert.deepEqual(p?.filled, [])
})

test("English: a debugging text with its symptom is complete, without the symptom it asks for it", () => {
  const done = predict("fix the login page it shows an error", input())
  assert.equal(done?.missing, null)
  assert.deepEqual(done?.filled, ["symptom"])
  assert.equal(predict("fix the login", input())?.missing?.id, "symptom")
})

test("Arabic: two words are enough, and the label follows the typed letters", () => {
  const p = predict("أضف زر", input())
  assert.equal(p?.intent.spec.category?.id, "implementation")
  assert.equal(p?.missing?.id, "where")
  assert.equal(p?.missing?.label.ar, "مكانه (المستودع أو الصفحة أو الملف)")
  assert.equal(hintLabel("أضف زر", p!.missing!.label), p!.missing!.label.ar)
  assert.equal(hintLabel("add a button", p!.missing!.label), p!.missing!.label.en)
})

test("a term inside another word does not fill a slot ('on' in 'cron'), a whole word does", () => {
  const inside = predict("schedule the cron job nightly", input())
  assert.equal(inside?.intent.spec.category?.id, "automation")
  assert.equal(inside?.missing?.id, "trigger")
  assert.deepEqual(inside?.filled, [])
  const whole = predict("schedule the cron job on mondays", input())
  assert.equal(whole?.missing, null)
  assert.deepEqual(whole?.filled, ["trigger"])
})

test("a selected repo fills where", () => {
  const p = predict("add a button", input({ repo: "machine" }))
  assert.equal(p?.missing, null)
  assert.deepEqual(p?.filled, ["where"])
  assert.deepEqual(p?.intent.contextRefs.find((r) => r.kind === "repo"), { kind: "repo", value: "machine", authority: "selected" })
})

test("an attachment counts the way buildTask says: it fills where, target and data, never the symptom", () => {
  assert.equal(predict("add a button", input({ attachments: ["page.tsx"] }))?.missing, null)
  assert.equal(predict("review the code", input({ attachments: ["a.diff"] }))?.missing, null)
  assert.equal(predict("analyze the numbers", input({ attachments: ["sales.csv"] }))?.missing, null)
  assert.equal(predict("fix the login", input({ attachments: ["shot.png"] }))?.missing?.id, "symptom")
  // a references block in the text is read as `prepare` reads it: scored without the block, its rows are the attachments
  const withBlock = `add a button\n\n${REF_HEAD}\n- page.tsx — /tmp/page.tsx`
  const p = predict(withBlock, input())
  assert.equal(p?.missing, null)
  assert.deepEqual(p?.intent.spec.sources.filter((s) => s.kind === "attachment").map((s) => s.value), ["page.tsx"])
})

test("null: too short, a command, a formula, too long, the fallback", () => {
  assert.equal(predict("", input()), null)
  assert.equal(predict("fix it", input()), null)
  assert.equal(predict("add button", input()), null)
  assert.equal(predict("أضف", input()), null)
  assert.equal(predict("/fix the login page now", input()), null)
  assert.equal(predict("## Task\nadd a button to the page", input()), null)
  assert.equal(predict("## المهمة\nأضف زر", input()), null)
  assert.equal(predict(`add a button ${"x ".repeat(MAX_CHARS)}`, input()), null)
  assert.equal(predict("zxqv blorp wibble", input()), null)
  assert.equal(predict("add a button", input({ categories: { ...CATS, categories: [] } })), null)
})

test("missing agrees with buildTask(...).missing[0] and filled with the rest", () => {
  for (const text of ["add a button", "fix the login", "review the code", "write a post about term", "analyze the data", "schedule the cron job nightly", "email the school about fees", "أضف زر", "راجع الكود", "fix the login page it shows an error"]) {
    for (const repo of [null, "machine"]) {
      const gate = runGate({ raw: text, source: "typed", selectedDept: "tech", packs: PACKS, vocab: EMPTY_VOCAB, catalog: [], repo })
      const task = buildTask(gate, { id: "x", refined: null, categories: CATS, selectedDept: "tech" })
      const p = predict(text, input({ repo }))
      assert.equal(p?.missing?.id, task.missing[0]?.id, `${text} / ${repo}`)
      if (task.missing[0] && p?.missing) assert.equal(p.missing.label.en, task.missing[0].label)
      assert.equal(p?.filled.length, (CATS.categories.find((c) => c.id === task.category?.id)?.requires.length ?? 0) - task.missing.length)
      assert.equal(p?.intent.spec.category?.id, task.category?.id)
    }
  }
})

test("a 400-character text is predicted in under 5 ms (median of 200 runs, after warm-up)", () => {
  const text = ("fix the login page when it shows an error after the user signs in. ".repeat(8) + "x".repeat(400)).slice(0, MAX_CHARS)
  assert.equal(text.length, MAX_CHARS)
  const i = input()
  for (let n = 0; n < 30; n++) predict(text, i)
  const ms: number[] = []
  for (let n = 0; n < 200; n++) {
    const t0 = performance.now()
    predict(text, i)
    ms.push(performance.now() - t0)
  }
  ms.sort((a, b) => a - b)
  const median = ms[100]!
  console.log(`predict median over 200 runs: ${median.toFixed(3)} ms`)
  assert.ok(median < 5, `median ${median} ms`)
})

test("a page or a file named in the text says where, with no repo picked", () => {
  assert.equal(predict("add a button", input({ repo: null }))?.missing?.id, "where")
  assert.equal(predict("add a button on the settings page", input({ repo: null }))?.missing, null)
  assert.equal(predict("أضف زر في صفحة الإعدادات", input({ repo: null }))?.missing, null)
})
