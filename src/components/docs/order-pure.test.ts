import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { askArgs, mentionTarget, targetRows } from "../chat/target-pure.ts"
import { saneCategories } from "../gate/task.ts"
import { enhance, EMPTY_VOCAB, packFor } from "../gate/pure.ts"
import type { GatePack } from "../gate/types.ts"
import { buildTask, runGate } from "../intent/recorded.ts"
import {
  barPct, CHANNELS, columnsOf, CONTEXT_EXAMPLE, CONTEXT_STEPS, contextLine, depthOf, DEPT_IDS, DEPTS, FIRST, FORMULA_MAX, picks, PLAN_STEPS, prefaceLine, PROMPT_HEADS, rankScores,
  REPO_BLOCKS, SENDS, STATIONS, STEPS,
} from "./order-pure.ts"

/** The pick rule of the reader (intent/read.rs PICK_MIN_SCORE and PICK_MIN_MARGIN). */
const PICK_MIN_SCORE = 2
const PICK_MIN_MARGIN = 1

const PACKS: GatePack[] = JSON.parse(readFileSync(new URL("../gate/packs.fixture.json", import.meta.url), "utf8"))
const ARABIC = /[؀-ۿ]/

test("eight departments, twenty-one subs, 92 formulas; the repos match the packs", () => {
  assert.equal(DEPTS.length, 8)
  assert.equal(DEPTS.reduce((n, d) => n + d.subs.length, 0), 21)
  assert.equal(DEPTS.reduce((n, d) => n + d.formulas, 0), 92)
  assert.equal(Math.max(...DEPTS.map((d) => d.formulas)), FORMULA_MAX)
  assert.equal(PACKS.length, DEPTS.length)
  for (const d of DEPTS) {
    const pack = packFor(PACKS, d.id)
    assert.ok(pack, d.id)
    assert.deepEqual(d.repos, pack.repos, `${d.id} repos`)
    assert.deepEqual(d.subs, (pack.sub_rules ?? []).map((s) => s.name), `${d.id} subs`)
    // The recorded packs may be older than kun (support gained one on 2026-12-05): the drawn count is never below them.
    assert.ok(d.formulas >= (pack.formulas ?? []).length, `${d.id} formulas`)
  }
  // every repo a pack names is drawn, with a block count
  const drawn = new Set(REPO_BLOCKS.map((r) => r.repo))
  for (const d of DEPTS) for (const r of d.repos) assert.ok(drawn.has(r), r)
  for (const r of REPO_BLOCKS) assert.ok(r.samples.length <= 3 && r.samples.length <= r.count)
})

test("context strings quote chat/rust.rs: the line, the preface, and the four narrowing steps", () => {
  const c = CONTEXT_EXAMPLE
  assert.equal(contextLine(c.dept, c.sub, c.repo, c.block, c.path), "Context: tech › mobile · hogwarts › admission block (src/components/school-dashboard/admission)")
  assert.equal(contextLine("tech", null, "hogwarts", "admission", null), "Context: hogwarts › admission block")
  assert.equal(contextLine("tech", "web", null, null, null), "Context: tech › web")
  assert.equal(contextLine("tech", null, null, null, null), null)
  assert.equal(prefaceLine("hogwarts", "tech"), "Working in hogwarts for the tech department.")
  assert.deepEqual(CONTEXT_STEPS.map((s) => s.id), ["profile", "pack", "repo", "block"])
  for (const s of CONTEXT_STEPS) assert.ok(s.from && s.value && ARABIC.test(s.what.ar))
})

test("the first message: its scores obey the pick rule and match a real run of the gate", () => {
  const ranked = rankScores(FIRST.scores)
  assert.equal(ranked.length, DEPT_IDS.length)
  assert.equal(picks(ranked), FIRST.pick.dept)
  assert.ok(ranked[0][1] >= PICK_MIN_SCORE && ranked[0][1] - ranked[1][1] >= PICK_MIN_MARGIN)
  assert.equal(ranked[0][1] - ranked[1][1], FIRST.pick.margin)
  assert.equal(picks([["a", 3], ["b", 3]]), null)
  assert.equal(picks([["a", 1], ["b", 0]]), null)
  assert.equal(barPct(3), 50)
  // the real gate, packs only (no learned vocabulary), on the machine's fixture of the live packs
  const g = runGate({ raw: FIRST.text, source: "typed", selectedDept: "tech", packs: PACKS, vocab: EMPTY_VOCAB, catalog: [], repo: "hogwarts" })
  assert.deepEqual(g.scores, FIRST.scores)
  assert.equal(g.dept, FIRST.pick.dept)
  assert.equal(g.score, FIRST.pick.score)
  assert.equal(g.margin, FIRST.pick.margin)
  assert.equal(g.sub, FIRST.pick.sub)
  assert.equal(g.formula, FIRST.formula)
  assert.equal(g.route, FIRST.route)
  assert.equal(g.lane, FIRST.lane)
  assert.equal(g.corrected, FIRST.corrected)
  assert.equal(g.loose, FIRST.loose)
  assert.deepEqual(g.why, FIRST.why.map((w) => `sub:${w.sub}:${w.term}`))
  // the category and the missing line, then the prompt itself, heading by heading, line by line
  const cats = saneCategories(JSON.parse(readFileSync(new URL("../gate/categories.fixture.json", import.meta.url), "utf8")))
  const task = buildTask(g, { id: "x", refined: null, categories: cats, selectedDept: "tech" })
  assert.equal(task.category?.id, FIRST.category)
  assert.deepEqual(task.missing.map((m) => m.label), [FIRST.missing.en])
  const out = enhance(g, packFor(PACKS, "tech"), "en", task, cats.categories.find((c) => c.id === FIRST.category) ?? null, [])
  const parts = out.split(/^## .*$/m).slice(1).map((p) => p.trim().split("\n").filter(Boolean))
  assert.equal(parts.length, FIRST.prompt.length)
  FIRST.prompt.forEach((sec, i) => {
    const want = sec.lines.map((l) => l.en)
    const got = parts[i].filter((l) => l !== "Restate this as the formula, then execute.")
    assert.deepEqual(got, want, PROMPT_HEADS.en[i])
  })
  assert.deepEqual([...out.matchAll(/^## (.*)$/gm)].map((m) => m[1]), PROMPT_HEADS.en)
  for (const sec of FIRST.prompt) for (const l of sec.lines) assert.ok(l.en && (ARABIC.test(l.ar) || l.ar === l.en))
  assert.ok(ARABIC.test(FIRST.restate.ar) && PROMPT_HEADS.ar.every((h) => ARABIC.test(h)))
})

test("Gabriel's plan: five columns, no loops, exactly one owner step and it is last", () => {
  const depth = depthOf(STEPS)
  assert.equal(Math.max(...depth.values()), 4)
  const cols = columnsOf(STEPS)
  assert.equal(cols.length, 5)
  assert.deepEqual(STEPS.filter((s) => s.owner).map((s) => s.id), [7])
  assert.equal(depth.get(7), 4)
  assert.throws(() => depthOf([{ id: 1, title: { en: "a", ar: "أ" }, dept: "x", lane: "free", dep: [2] }, { id: 2, title: { en: "b", ar: "ب" }, dept: "x", lane: "free", dep: [1] }]), /loop/)
  assert.throws(() => depthOf([{ id: 1, title: { en: "a", ar: "أ" }, dept: "x", lane: "free", dep: [9] }]), /does not exist/)
})

test("the delegation timeline: seven numbered rows, each with a tool and Arabic", () => {
  assert.deepEqual(PLAN_STEPS.map((s) => s.n), [1, 2, 3, 4, 5, 6, 7])
  for (const s of PLAN_STEPS) assert.ok(s.tool && ARABIC.test(s.who.ar) && ARABIC.test(s.note.ar) && ARABIC.test(s.model.ar))
  assert.equal(PLAN_STEPS[0].tool, "gabriel plan --dry --json")
})

test("the channels match the chat's targets; seven sends cover seats, agents, Kun and the fallback", () => {
  const rows = targetRows(null, [{ id: "chatgpt", name: "ChatGPT" }, { id: "deepseek", name: "DeepSeek" }, { id: "gemini", name: "Gemini" }, { id: "glm", name: "GLM" }], "Kun")
  const agents = rows.filter((r) => r.group === "agent").map((r) => r.name)
  assert.deepEqual(CHANNELS.find((c) => c.id === "agents")?.items.slice(0, agents.length), agents)
  assert.deepEqual(CHANNELS.find((c) => c.id === "seats")?.items, rows.filter((r) => r.group === "seat").map((r) => r.name))
  assert.equal(SENDS.length, 7)
  assert.deepEqual(SENDS.map((s) => s.n), [1, 2, 3, 4, 5, 6, 7])
  const kinds = new Set(SENDS.map((s) => s.kind))
  for (const k of ["seat", "agent", "kun", "fallback", "any"]) assert.ok(kinds.has(k as never), k)
  // a send with a target names one the chat really accepts; "ask Codex to" really switches it
  for (const s of SENDS.filter((x) => x.target)) assert.ok(s.target === "kun" || Object.keys(askArgs(s.target)).length > 0, s.target!)
  const words = SENDS.find((s) => s.how === "words")!
  assert.equal(mentionTarget("ask codex to look at the form", rows), words.target)
  assert.equal(mentionTarget("اطلب من codex يراجع النموذج", rows), words.target)
  for (const s of SENDS) assert.ok(s.name.ar && ARABIC.test(s.note.ar))
})

test("every station follows one pattern: a line, then three points, in both languages", () => {
  assert.equal(STATIONS.length, 7)
  for (const s of STATIONS) {
    assert.equal(s.points.length, 3, s.id)
    for (const x of [s.name, s.note, ...s.points]) assert.ok(x.en.trim() && ARABIC.test(x.ar), `${s.id}: ${x.en}`)
  }
})
