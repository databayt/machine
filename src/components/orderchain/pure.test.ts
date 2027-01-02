import { test } from "node:test"
import assert from "node:assert/strict"

import { arrows, boxes, litOf, LOOP } from "./loop-pure.ts"
import { changesOf, choiceIn, clock, modelName, parseMenu, parseRows, parseRun, parseTools, runFor, stillOf, troubleOf, wantOf, whenOf } from "./pure.ts"

const L = (en: string) => ({ en, ar: `${en}-ar` })
const MENU = parseMenu({
  lines: [
    { id: "a", title: L("A"), uses: ["issue", "band"], asks: null },
    { id: "b", title: L("B"), uses: [], asks: { title: L("Which"), options: [{ id: "x", title: L("X") }, { id: "y", title: L("Y") }] } },
  ],
  issues: [{ id: "one", title: L("One") }, { id: "two", title: L("Two") }],
  bands: [{ id: "low", title: L("Low") }],
  heroes: [{ id: "h", title: L("H") }],
  levels: [{ id: "draft", title: L("Draft") }, { id: "standard", title: L("Standard") }],
  missing: [{ line: "a", title: L("A"), text: L("Needs A") }, { text: L("Needs a thing") }],
  parts: [{ id: "ai", title: L("AI"), who: "somebody", status: "works" }],
})

test("a choice falls back to the lists, and only what the output uses is sent", () => {
  assert.deepEqual(choiceIn(null, MENU), { line: "a", issue: "one", band: "low", hero: "h", ask: null, level: "standard" })
  const c = choiceIn({ line: "b", issue: "two", ask: "gone", hero: 7, level: "draft" }, MENU)
  assert.deepEqual(c, { line: "b", issue: "two", band: "low", hero: "h", ask: "x", level: "draft" })
  assert.deepEqual(wantOf(c, MENU), { line: "b", issue: null, band: null, hero: null, ask: "x", level: "draft" })
  assert.deepEqual(wantOf({ ...c, line: "a" }, MENU), { line: "a", issue: "two", band: "low", hero: null, ask: null, level: "draft" })
})

test("the menu keeps what it can read", () => {
  assert.equal(MENU.missing[1].line, null)
  assert.deepEqual(MENU.parts[0].who, { en: "somebody", ar: "somebody" })
  assert.deepEqual(parseMenu("noise"), { lines: [], issues: [], bands: [], heroes: [], levels: [], steps: [], missing: [], parts: [] })
})

const RUN = {
  id: "1-a-one", line: "a", state: "person", made: "2026-01-01T10:00:00Z", issue: "one", band: "low", hero: null, ask: null, step: L("Look"),
  at: { id: "yes", title: L("Look"), by: "person", part: "feedback" },
  blocks: [{ kind: "text", ar: "نص" }, { kind: "hologram", file: "x" }, { kind: "image", file: "/r/a.png" }, { kind: "image" }],
  faults: [{ ...L("Bad"), quote: "word" }], tries: [{ step: "w", ok: false, broke: "limit" }],
  level: "high", given: { asked: "For a nursery", series: L("S"), notes: [{ title: L("N"), use: L("Do this") }, { title: L("No use") }], lessons: 2 },
  person: { ask: L("Yes?"), reasons: [{ id: "calm", title: L("Calm") }], pages: 3 },
}
test("a run is read, and an unknown kind of block is passed over", () => {
  const r = parseRun(RUN)!
  assert.deepEqual(r.blocks.map((b) => b.kind), ["text", "image"])
  assert.equal(r.faults[0].quote, "word")
  assert.equal(r.person?.pages, 3)
  assert.deepEqual([r.level, r.given.asked, r.given.notes.length, r.given.lessons], ["high", "For a nursery", 1, 2])
  // A clone from before this printed no such thing.
  assert.deepEqual(parseRun({ ...RUN, given: undefined })!.given, { asked: null, series: null, notes: [], lessons: 0 })
  // The question is asked only while the run waits for a person.
  assert.equal(parseRun({ ...RUN, state: "done" })?.person, null)
  // A start that needs something first answers no run.
  assert.equal(parseRun({ missing: [] }), null)
})

test("the run shown is the newest with this very choice", () => {
  const rows = parseRows({ runs: [{ ...RUN, id: "3", issue: "two" }, { ...RUN, id: "2" }, RUN, { line: "a" }] })
  assert.equal(rows.length, 3)
  assert.equal(runFor(rows, { line: "a", issue: "one", band: "low", hero: null, ask: null, level: "draft" })?.id, "2")
  assert.equal(runFor(rows, { line: "b", issue: null, band: null, hero: null, ask: "x", level: null }), undefined)
})

test("an error is a code with words, or a sentence", () => {
  assert.deepEqual(troubleOf("not-installed"), { code: "not-installed", detail: null })
  assert.deepEqual(troubleOf("limit: 2026-12-24T09:00:00Z"), { code: "limit", detail: "2026-12-24T09:00:00Z" })
  assert.deepEqual(troubleOf("limit:"), { code: "limit", detail: null })
  assert.equal(troubleOf("busy: a picture is being made already; try again later").code, "picture-busy")
  assert.deepEqual(troubleOf("Error: something new"), { code: "said", detail: "something new" })
})

test("tools and small words", () => {
  const t = parseTools({ seats: ["chatgpt"], computer: [{ id: "c", ready: true }], items: [{ id: "i", state: "planned", why: L("Why") }], accounts: [{ target: "image:gemini", ready: false, reason: "restricted" }] })
  assert.deepEqual([t.computer[0].name, t.items[0].why?.en, t.accounts[0].reason], ["c", "Why", "restricted"])
  assert.equal(modelName("claude-opus-5-6"), "Opus 5.6")
  assert.equal(modelName("other"), "other")
  assert.equal(stillOf("/r/film.mp4"), "/r/film.jpg")
  assert.match(clock("2026-01-01T10:05:00Z"), /^\d\d:05$/)
  assert.equal(clock("resets 3pm"), "resets 3pm")
  const noon = new Date(2026, 0, 1, 12)
  assert.equal(whenOf(new Date(2026, 0, 1, 15, 5).toISOString(), noon, "en"), "15:05")
  assert.match(whenOf(new Date(2026, 0, 2, 6, 42).toISOString(), noon, "en"), /^Friday.*06:42$/)
  assert.equal(whenOf("3pm", noon, "en"), "3pm")
  assert.equal(whenOf(new Date(2026, 0, 1, 15, 5).toISOString(), noon, "ar"), "١٥:٠٥")
})

test("the drawing fits its frame, closes, and is mirrored for Arabic", () => {
  for (const rtl of [false, true]) {
    for (const b of boxes(rtl)) assert.ok(b.x >= 0 && b.x + b.w <= LOOP.width && b.y >= 0 && b.y + b.h <= LOOP.height, b.id)
    assert.ok(arrows(rtl).every((a) => a.line.startsWith("M") && !a.head.includes("NaN")))
  }
  const [ltr, rtl] = [boxes(false), boxes(true)]
  assert.ok(ltr.find((b) => b.id === "out")!.x > ltr.find((b) => b.id === "ref")!.x)
  assert.ok(rtl.find((b) => b.id === "out")!.x < rtl.find((b) => b.id === "ref")!.x)
  const overlap = ltr.some((a, i) => ltr.some((b, j) => i < j && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h))
  assert.equal(overlap, false)
  assert.equal(litOf("ai"), "ai")
  assert.equal(litOf("nothing"), null)
})

test("a person edits only the parts the clone names, and only what changed is sent", () => {
  const fields = [{ id: "top", label: L("Top"), lang: "ar", text: "نص" }, { id: "low.0", label: L("Low"), lang: "en", text: "Word" }, { id: "gone" }]
  const p = parseRun({ ...RUN, person: { ...RUN.person, fields } })!.person!
  assert.deepEqual(p.fields.map((f) => f.id), ["top", "low.0"])
  assert.deepEqual(changesOf(p.fields, { top: " نص ", "low.0": "Words " }), { changed: { "low.0": "Words" }, empty: false })
  assert.equal(changesOf(p.fields, { top: "  " }).empty, true)
  // A clone from before this names none, and the screen offers no edit.
  assert.deepEqual(parseRun(RUN)!.person!.fields, [])
})
