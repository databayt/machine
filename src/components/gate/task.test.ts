// node --test src/components/gate/task.test.ts
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { buildTask, runGate } from "../intent/recorded.ts"
import { EMPTY_VOCAB, RESTATE, enhance, newLine, packFor } from "./pure.ts"
import { categoryOf, saneCategories } from "./task.ts"
import type { GatePack } from "./types.ts"

const PACKS: GatePack[] = JSON.parse(readFileSync(new URL("./packs.fixture.json", import.meta.url), "utf8"))
const CATS = saneCategories(JSON.parse(readFileSync(new URL("./categories.fixture.json", import.meta.url), "utf8")))

const gate = (raw: string, over: { selectedDept?: string; repo?: string | null; packs?: GatePack[] } = {}) =>
  runGate({ raw, source: "typed", selectedDept: over.selectedDept ?? "tech", packs: over.packs ?? PACKS, vocab: EMPTY_VOCAB, catalog: [], repo: over.repo ?? null })

const headings = (s: string) => s.split("\n").filter((l) => l.startsWith("## "))

test("saneCategories tolerates anything", () => {
  assert.deepEqual(saneCategories(null), { version: 1, fallback: null, categories: [] })
  assert.deepEqual(saneCategories("x"), { version: 1, fallback: null, categories: [] })
  const f = saneCategories({ fallback: "g", categories: [{ id: "a" }, { name: "no id" }, null, { id: "g", triggers: { en: ["x", 3] } }] })
  assert.equal(f.fallback, "g")
  assert.deepEqual(f.categories.map((c) => c.id), ["a", "g"])
  assert.deepEqual(f.categories[0], { id: "a", version: 1, triggers: { en: [], ar: [] }, requires: [], deliverable: [], acceptance: [] })
  assert.deepEqual(f.categories[1]!.triggers.en, ["x"])
})

test("the fixture loads whole", () => {
  assert.equal(CATS.fallback, "general")
  assert.ok(CATS.categories.length >= 12)
})

test("repo mismatch: the selected repo is the working repo, the named one is a note", () => {
  const g = gate("fix the login bug in mkan", { repo: "hogwarts" })
  assert.equal(g.workRepo, "hogwarts")
  assert.equal(g.repoNamed, "mkan")
  assert.equal(g.repo, "mkan") // unchanged: the ledger and the old tests rely on it
  const t = buildTask(g, { id: "t", refined: null, categories: CATS, selectedDept: "tech" })
  assert.equal(t.repo.mismatch, true)
  assert.ok(t.assumptions.some((a) => /mkan/.test(a) && /hogwarts/.test(a)))
  const out = enhance(g, packFor(PACKS, g.usedDept), "en", t, categoryOf(t, CATS))
  assert.match(out, /- Repo: hogwarts/)
  assert.match(out, /- Mentioned: mkan — not the working repo \(hogwarts\); confirm before changing mkan/)
  assert.doesNotMatch(out, /- Repo: mkan/)
  const ar = enhance(g, packFor(PACKS, g.usedDept), "ar", t)
  assert.match(ar, /- المستودع: hogwarts/)
  assert.match(ar, /- مذكور: mkan/)
  const l = newLine(g, { id: "x", enhanced: out, category: "debugging", assumptions: t.assumptions })
  assert.equal(l.repoNamed, "mkan")
  assert.equal(l.category, "debugging")
})

test("no repo selected: the named repo shows as Repo, as before", () => {
  const g = gate("fix the login bug in mkan")
  assert.equal(g.workRepo, null)
  assert.equal(g.repoNamed, "mkan")
  const out = enhance(g, packFor(PACKS, g.usedDept), "en")
  assert.match(out, /- Repo: mkan/)
  assert.doesNotMatch(out, /Mentioned/)
})

// A pack whose only formula is generic: no department formula matches.
const GENERIC: GatePack[] = PACKS.map((p) => ({ ...p, formulas: [] }))

test("enhance: the category's deliverable and acceptance go on the generic path, five headings, RESTATE last", () => {
  const g = gate("the login page shows an error after I sign in", { packs: GENERIC })
  assert.equal(g.formula, null)
  const t = buildTask(g, { id: "t", refined: null, categories: CATS, selectedDept: "tech" })
  const out = enhance(g, packFor(GENERIC, g.usedDept), "en", t, categoryOf(t, CATS))
  assert.match(out, /- The root cause, with the evidence that proves it/)
  assert.match(out, /- Done when: The failing case is reproduced before the fix and passes after it/)
  assert.equal(headings(out).length, 5)
  assert.ok(out.endsWith(RESTATE))
  assert.match(out, /- Assumed: /)
})

test("enhance: missing information is asked about, never guessed", () => {
  const g = gate("fix the login", { packs: GENERIC })
  const t = buildTask(g, { id: "t", refined: null, categories: CATS, selectedDept: "tech" })
  const out = enhance(g, packFor(GENERIC, g.usedDept), "en", t, categoryOf(t, CATS))
  assert.match(out, /- Missing: what fails and how it shows \(error text, page, steps\) — ask before guessing if it changes the result/)
  assert.equal(headings(out).length, 5)
  assert.ok(out.endsWith(RESTATE))
})

test("enhance without a task or category is the old prompt", () => {
  const g = gate("fix the login bug in hogwarts", { packs: GENERIC })
  const out = enhance(g, packFor(GENERIC, g.usedDept), "en")
  assert.doesNotMatch(out, /Assumed|Missing|Done when/)
})

test("enhance: a matched department formula does not take the category's deliverables", () => {
  const g = gate("make a reel for mkan")
  assert.equal(g.formula, "video.reel.footage")
  const cat = CATS.categories.find((c) => c.id === "content")!
  const t = buildTask(g, { id: "t", refined: null, categories: CATS, selectedDept: "tech" })
  const out = enhance(g, packFor(PACKS, g.usedDept), "en", t, cat)
  assert.doesNotMatch(out, /Done when/)
  assert.doesNotMatch(out, /Arabic first with the English mirrored/)
  assert.equal(headings(out).length, 5)
  assert.ok(out.endsWith(RESTATE))
})

test("the hand-picked department stays on the task, never in the prompt", () => {
  const g = gate("zzz qqq www", { selectedDept: "tech", repo: "hogwarts" })
  assert.equal(g.dept, null)
  const t = buildTask(g, { id: "x", refined: null, categories: CATS, selectedDept: "tech" })
  assert.ok(t.assumptions.some((a) => a.includes("picked by hand")))
  const out = enhance(g, packFor(PACKS, g.usedDept), "en", t, null)
  assert.ok(!out.includes("picked by hand"), out)
})

test("category lines describe the result, never who may send, publish, commit or execute", () => {
  for (const c of CATS.categories) {
    for (const line of [...c.deliverable, ...c.acceptance]) {
      assert.ok(!/\b(nothing is (sent|published|executed)|committed on main|no edits unless)\b/i.test(line), `${c.id}: ${line}`)
    }
  }
})

test("no references: enhance output is byte-equal with and without the refs argument", () => {
  const g = gate("fix the login page")
  const t = buildTask(g, { id: "t", refined: null, categories: CATS, selectedDept: "tech" })
  const cat = categoryOf(t, CATS)
  const p = packFor(PACKS, g.usedDept)
  assert.equal(enhance(g, p, "en", t, cat, []), enhance(g, p, "en", t, cat))
})
