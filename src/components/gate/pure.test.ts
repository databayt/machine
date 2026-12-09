// node --test src/components/gate/pure.test.ts
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { EMPTY_VOCAB, alreadyFormula, correct, speakSummary } from "./pure.ts"
import type { GatePack, Vocab } from "./types.ts"
import { VOCAB } from "./vocab.fixture.ts"

/** The eight real packs, regenerated from kun/departments/<dept> by `pnpm gate:fixture` (the fields the gate reads). */
const PACKS: GatePack[] = JSON.parse(readFileSync(new URL("./packs.fixture.json", import.meta.url), "utf8"))

test("correct fixes whole tokens only and keeps every span between them", () => {
  assert.deepEqual(correct("improve the promt  pipline, now", VOCAB), {
    text: "improve the prompt  pipeline, now",
    fixes: [
      { from: "promt", to: "prompt" },
      { from: "pipline", to: "pipeline" },
    ],
  })
  assert.equal(correct("a promtly reply", VOCAB).text, "a promtly reply", "a longer word is not a typo")
  assert.equal(correct("Promt and PROMT", VOCAB).text, "Prompt and PROMPT")
  assert.equal(correct("fix hogwart\nnow", VOCAB).text, "fix hogwarts\nnow")
  assert.equal(correct("nothing to fix", VOCAB).text, "nothing to fix")
  assert.equal(correct("promt", EMPTY_VOCAB).text, "promt")
})

test("correct folds like the keyword matcher: Arabic marks and the article do not hide a typo", () => {
  const v: Vocab = { ...EMPTY_VOCAB, dictionary: { المدرسه: "المدرسة", شرحه: "شرح" } }
  assert.equal(correct("اكتب عن المدرسَه الآن", v).text, "اكتب عن المدرسة الآن")
  assert.equal(correct("اكتب شرحه", v).text, "اكتب شرح")
  // A key that is more than one word is no correction.
  assert.equal(correct("log in now", { ...EMPTY_VOCAB, dictionary: { "log in": "login" } }).text, "log in now")
})

test("a text that is already a formula is recognised", () => {
  assert.ok(alreadyFormula("## Task\nx\n\n## Context\ny"))
  assert.ok(alreadyFormula("## المهمة\nx"))
  assert.ok(!alreadyFormula("fix the Task list"))
})

test("speakSummary keeps at most 300 characters, ends on a sentence, drops code", () => {
  assert.equal(speakSummary("Short answer."), "Short answer.")
  const long = `${"This is a sentence about the plan. ".repeat(20)}`
  const s = speakSummary(long)
  assert.ok(s.length <= 300 && s.endsWith("."), s)
  assert.equal(speakSummary("Before\n```ts\nconst a = 1\n```\nAfter"), "Before After")
  assert.ok(speakSummary("كلمة ".repeat(200)).length <= 300)
})

test("every real pack carries 2-6 subs with words, and the fixture reads them", () => {
  for (const p of PACKS) {
    const n = p.sub_rules?.length ?? 0
    assert.ok(n >= 2 && n <= 6, `${p.department} has ${n} subs`)
    for (const s of p.sub_rules ?? []) assert.ok(s.keywords.en.length + s.keywords.ar.length > 0, `${s.name} has words`)
  }
  const names = PACKS.flatMap((p) => (p.sub_rules ?? []).map((s) => s.name))
  assert.equal(new Set(names).size, names.length, "sub names are unique across departments")
  for (const p of PACKS) for (const s of p.sub_rules ?? []) for (const f of s.formulas) assert.ok(p.formulas?.some((x) => x.id === f), `${s.name}: ${f} is a formula of ${p.department}`)
})
