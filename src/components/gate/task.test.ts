// node --test src/components/gate/task.test.ts
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { rowTitle, splitReferences, withReferences } from "../chat/attach.ts"
import { EMPTY_VOCAB, RESTATE, enhance, newLine, packFor, runGate } from "./pure.ts"
import { buildTask, classify, missingInfo, saneCategories } from "./task.ts"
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

test("classify: English, Arabic, ties and the fallback", () => {
  assert.equal(classify("the login page shows an error after I sign in", CATS)?.id, "debugging")
  assert.equal(classify("راجع الكود في ملف الدخول", CATS)?.id, "review")
  assert.equal(classify("write a post about the new term for parents", CATS)?.id, "content")
  assert.equal(classify("zxqv blorp wibble", CATS)?.id, "general")
  assert.equal(classify("zxqv", { ...CATS, fallback: null }), null)
  assert.equal(classify("anything", { version: 1, fallback: null, categories: [] }), null)
})

test("classify is deterministic: a longer trigger wins a tie, then the id", () => {
  const f = saneCategories({
    fallback: null,
    categories: [
      { id: "b", triggers: { en: ["alpha"] } },
      { id: "a", triggers: { en: ["alpha"] } },
      { id: "c", triggers: { en: ["alpha beta"] } },
    ],
  })
  assert.equal(classify("alpha", f)?.id, "a")
  assert.equal(classify("alpha beta", f)?.id, "c")
})

test("missingInfo: a symptom, a repo, the target", () => {
  const dbg = CATS.categories.find((c) => c.id === "debugging")!
  const impl = CATS.categories.find((c) => c.id === "implementation")!
  assert.deepEqual(missingInfo("fix the login", dbg, { repo: null }).map((m) => m.id), ["symptom"])
  assert.match(missingInfo("fix the login", dbg, { repo: null })[0]!.label, /what fails/)
  assert.deepEqual(missingInfo("the login shows an error", dbg, { repo: null }), [])
  assert.deepEqual(missingInfo("implement the export", impl, { repo: "hogwarts" }), [])
  assert.deepEqual(missingInfo("implement the export", impl, { repo: null }).map((m) => m.id), ["where"])
  assert.deepEqual(missingInfo("anything", null, { repo: null }), [])
})

test("buildTask: sources, assumptions and the category", () => {
  const g = gate("zxqv blorp wibble", { selectedDept: "tech" })
  const t = buildTask(g, { id: "t1", refined: null, categories: CATS, selectedDept: "tech" })
  assert.equal(t.version, 1)
  assert.equal(t.original, "zxqv blorp wibble")
  assert.deepEqual(t.department, { id: "tech", sub: null, by: "selected" })
  assert.deepEqual(t.category, { id: "general", version: 1 })
  assert.deepEqual(t.formula, { id: null, by: "pack" })
  assert.equal(t.assumptions.length, 2)
  assert.match(t.assumptions[0]!, /picked by hand/)
  assert.match(t.assumptions[1]!, /No repository/)
  assert.deepEqual(t.sources, [
    { kind: "typed", authority: "explicit" },
    { kind: "department", value: "tech", authority: "selected" },
  ])
  const r = buildTask(g, { id: "t2", refined: "## Task\nx", categories: CATS, selectedDept: "tech" })
  assert.match(r.assumptions.at(-1)!, /refine/)
  assert.deepEqual(r.sources.at(-1), { kind: "refine", authority: "inferred" })
  const b = buildTask(g, { id: "t2b", refined: "brief", categories: CATS, selectedDept: "tech", rewrittenBy: "front" })
  assert.match(b.assumptions.at(-1)!, /brief by the front layer/)
  assert.doesNotMatch(b.assumptions.at(-1)!, /by refine/)
  assert.deepEqual(b.sources.at(-1), { kind: "brief", authority: "inferred" })
  const v = buildTask({ ...g, source: "voice" }, { id: "t3", refined: null, categories: CATS, selectedDept: "tech" })
  assert.equal(v.sources[0]!.kind, "voice")
})

test("buildTask: a routed department with a selected repo has no assumptions", () => {
  const g = gate("fix the login bug in hogwarts", { repo: "hogwarts" })
  const t = buildTask(g, { id: "t", refined: null, categories: CATS, selectedDept: "tech" })
  assert.deepEqual(t.assumptions, [])
  assert.equal(t.department.by, "words")
  assert.deepEqual(t.repo, { working: "hogwarts", named: "hogwarts", mismatch: false })
  assert.ok(t.sources.some((s) => s.kind === "repo" && s.authority === "selected"))
  assert.ok(t.sources.some((s) => s.kind === "repo-mention" && s.authority === "inferred"))
})

test("repo mismatch: the selected repo is the working repo, the named one is a note", () => {
  const g = gate("fix the login bug in mkan", { repo: "hogwarts" })
  assert.equal(g.workRepo, "hogwarts")
  assert.equal(g.repoNamed, "mkan")
  assert.equal(g.repo, "mkan") // unchanged: the ledger and the old tests rely on it
  const t = buildTask(g, { id: "t", refined: null, categories: CATS, selectedDept: "tech" })
  assert.equal(t.repo.mismatch, true)
  assert.ok(t.assumptions.some((a) => /mkan/.test(a) && /hogwarts/.test(a)))
  const out = enhance(g, packFor(PACKS, g.usedDept), "en", t, classify(g.corrected, CATS))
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
  const cat = classify(g.corrected, CATS)
  const t = buildTask(g, { id: "t", refined: null, categories: CATS, selectedDept: "tech" })
  const out = enhance(g, packFor(GENERIC, g.usedDept), "en", t, cat)
  assert.match(out, /- The root cause, with the evidence that proves it/)
  assert.match(out, /- Done when: The failing case is reproduced before the fix and passes after it/)
  assert.equal(headings(out).length, 5)
  assert.ok(out.endsWith(RESTATE))
  assert.match(out, /- Assumed: /)
})

test("enhance: missing information is asked about, never guessed", () => {
  const g = gate("fix the login", { packs: GENERIC })
  const t = buildTask(g, { id: "t", refined: null, categories: CATS, selectedDept: "tech" })
  const out = enhance(g, packFor(GENERIC, g.usedDept), "en", t, classify(g.corrected, CATS))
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

test("the labelled category cases stay at or above 90% (gate:eval prints the misses)", () => {
  const cases: { text: string; category: string }[] = JSON.parse(readFileSync(new URL("./categories.cases.json", import.meta.url), "utf8"))
  const right = cases.filter((c) => classify(c.text, CATS)?.id === c.category).length
  assert.ok(right / cases.length >= 0.9, `${right}/${cases.length}`)
})

// ---- attachments as sources --------------------------------------------------------------------------

test("attachments are sources with authority provided, one per title", () => {
  const g = gate("fix the login page")
  const t = buildTask(g, { id: "t", refined: null, categories: CATS, selectedDept: "tech", attachments: ["shot.png", "spec.pdf"] })
  assert.deepEqual(t.sources.filter((s) => s.kind === "attachment"), [
    { kind: "attachment", value: "shot.png", authority: "provided" },
    { kind: "attachment", value: "spec.pdf", authority: "provided" },
  ])
  assert.equal(buildTask(g, { id: "t", refined: null, categories: CATS, selectedDept: "tech" }).sources.some((s) => s.kind === "attachment"), false)
})

test("the category of a text with references equals the category of its body", () => {
  const body = "the login page shows an error after I sign in"
  const withRefs = withReferences(body, [{ key: "k", kind: "file", title: "write a post about the new term for parents.png", ref: "/x/y.png" }])
  const s = splitReferences(withRefs)!
  assert.equal(classify(s.body, CATS)?.id, "debugging")
  assert.equal(buildTask(gate(s.body), { id: "t", refined: null, categories: CATS, selectedDept: "tech", attachments: s.rows.map(rowTitle) }).category?.id, "debugging")
  // scored on the whole text, the attachment's title would pull it elsewhere: that is what the split prevents
  assert.notEqual(classify(withRefs, CATS)?.id, "debugging")
})

test("an attached file satisfies where / target / data, never symptom or audience", () => {
  const impl = CATS.categories.find((c) => c.requires.some((r) => r.id === "where"))!
  const text = "do something unrelated xyz"
  assert.ok(missingInfo(text, impl, { repo: null }).some((m) => m.id === "where"))
  assert.equal(missingInfo(text, impl, { repo: null, attachments: true }).some((m) => m.id === "where"), false)
  const dbg = CATS.categories.find((c) => c.requires.some((r) => r.id === "symptom"))!
  assert.ok(missingInfo(text, dbg, { repo: null, attachments: true }).some((m) => m.id === "symptom"))
  const content = CATS.categories.find((c) => c.requires.some((r) => r.id === "audience"))!
  assert.ok(missingInfo(text, content, { repo: null, attachments: true }).some((m) => m.id === "audience"))
})

test("no references: enhance output is byte-equal with and without the refs argument", () => {
  const g = gate("fix the login page")
  const t = buildTask(g, { id: "t", refined: null, categories: CATS, selectedDept: "tech" })
  const cat = classify(g.corrected, CATS)
  const p = packFor(PACKS, g.usedDept)
  assert.equal(enhance(g, p, "en", t, cat, []), enhance(g, p, "en", t, cat))
})
