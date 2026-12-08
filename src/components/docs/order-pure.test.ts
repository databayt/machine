import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { askArgs, mentionTarget, targetRows } from "../chat/target-pure.ts"
import { saneCategories } from "../gate/task.ts"
import { enhance, EMPTY_VOCAB, packFor } from "../gate/pure.ts"
import type { GatePack } from "../gate/types.ts"
import { buildTask, runGate } from "../intent/recorded.ts"
import {
  barPct, CHANNELS, chainLayout, columnsOf, CONTEXT_EXAMPLE, CONTEXT_STEPS, contextLine, dagLayout, depthOf, DEPT_IDS, DEPTS, FIRST, FORMULA_MAX, hubLayout, HUB_BREAK, picks, PLAN_STEPS, prefaceLine, PROMPT_HEADS, rankScores,
  REPO_BLOCKS, SENDS, shapeLayout, SHAPE_BREAK, STATIONS, STEPS, wrapText,
} from "./order-pure.ts"

/** The pick rule of the reader (intent/read.rs PICK_MIN_SCORE and PICK_MIN_MARGIN). */
const PICK_MIN_SCORE = 2
const PICK_MIN_MARGIN = 1

const PACKS: GatePack[] = JSON.parse(readFileSync(new URL("../gate/packs.fixture.json", import.meta.url), "utf8"))
const ARABIC = /[؀-ۿ]/

test("the chain: seven stations, horizontal from 900px, vertical below; the loop has square corners", () => {
  assert.equal(STATIONS.length, 7)
  const h = chainLayout(1000, 330)
  assert.equal(h.vertical, false)
  assert.equal(h.boxes.length, 7)
  assert.ok(h.boxes.every((b, i) => i === 0 || b.x > h.boxes[i - 1].x))
  assert.ok(!/[CQ]/.test(h.loop))
  const v = chainLayout(400, 900)
  assert.equal(v.vertical, true)
  assert.ok(v.boxes.every((b, i) => i === 0 || b.y > v.boxes[i - 1].y))
  assert.ok(!/[CQ]/.test(v.loop))
  assert.equal(chainLayout(900, 290).vertical, false)
  assert.equal(chainLayout(899, 900).vertical, true)
})

test("wrapText breaks on a budget and keeps every word", () => {
  assert.deepEqual(wrapText("a bb ccc dddd", 5), ["a bb", "ccc", "dddd"])
  assert.deepEqual(wrapText("", 5), [])
  assert.equal(wrapText("one two three four", 9).join(" "), "one two three four")
})

test("eight departments, nineteen subs, 91 formulas; the repos match the packs", () => {
  assert.equal(DEPTS.length, 8)
  assert.equal(DEPTS.reduce((n, d) => n + d.subs.length, 0), 19)
  assert.equal(DEPTS.reduce((n, d) => n + d.formulas, 0), 91)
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

test("the shape: stacked below 720px with no edges; side by side above with one square-cornered edge per department-repo pair; all inside the box", () => {
  const pairs = DEPTS.reduce((n, d) => n + d.repos.length, 0)
  const inside = (boxes: { x: number; y: number; w: number; h: number }[], W: number, H: number) =>
    boxes.every((b) => b.x >= 0 && b.y >= 0 && b.w > 0 && b.h > 0 && b.x + b.w <= W + 0.001 && b.y + b.h <= H + 0.001)
  for (const [w, h] of [[1000, 540], [720, 540]] as const) {
    const l = shapeLayout(w, h)
    assert.equal(l.vertical, false)
    assert.equal(l.edges.length, pairs)
    assert.ok(l.edges.every((e) => !/[CQ]/.test(e.d)))
    assert.ok(inside([...l.depts, ...l.repos], w, h))
    assert.ok(l.depts.every((b) => b.x + b.w < l.repos[0].x))
  }
  const v = shapeLayout(400, 1100)
  assert.equal(v.vertical, true)
  assert.equal(v.edges.length, 0)
  assert.ok(inside([...v.depts, ...v.repos], 400, 1100))
  assert.ok(v.depts.every((b, i) => i === 0 || b.y > v.depts[i - 1].y))
  assert.ok(v.repos[0].y > v.depts[7].y + v.depts[7].h)
  assert.equal(shapeLayout(SHAPE_BREAK - 1, 1100).vertical, true)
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

test("the DAG layout gives every step a box and every dependency an edge, in both orientations", () => {
  for (const [w, h] of [[1000, 430], [400, 760]] as const) {
    const l = dagLayout(STEPS, w, h)
    assert.equal(l.vertical, w < 600)
    assert.equal(l.pos.size, STEPS.length)
    assert.equal(l.edges.length, STEPS.reduce((n, s) => n + s.dep.length, 0))
    for (const b of l.pos.values()) assert.ok(b.w > 0 && b.h > 0)
  }
})

test("the delegation timeline: seven numbered rows, each with a tool and Arabic", () => {
  assert.deepEqual(PLAN_STEPS.map((s) => s.n), [1, 2, 3, 4, 5, 6, 7])
  for (const s of PLAN_STEPS) assert.ok(s.tool && ARABIC.test(s.who.ar) && ARABIC.test(s.note.ar) && ARABIC.test(s.model.ar))
  assert.equal(PLAN_STEPS[0].tool, "gabriel plan --dry --json")
})

test("the hub: spokes to three groups with square corners, inside the box, stacked below 720px", () => {
  const inside = (b: { x: number; y: number; w: number; h: number }, W: number, H: number) => b.x >= 0 && b.y >= 0 && b.x + b.w <= W + 0.001 && b.y + b.h <= H + 0.001
  for (const [w, h, vertical] of [[1000, 380, false], [720, 380, false], [400, 500, true]] as const) {
    const l = hubLayout(w, h)
    assert.equal(l.vertical, vertical)
    assert.equal(l.groups.length, 3)
    assert.deepEqual(l.groups.map((g) => g.id), CHANNELS.map((c) => c.id))
    assert.ok(inside(l.ring, w, h) && inside(l.composer, w, h))
    assert.ok(l.composer.x > l.ring.x && l.composer.x + l.composer.w < l.ring.x + l.ring.w)
    for (const g of l.groups) {
      assert.ok(inside(g.box, w, h))
      assert.ok(!/[CQ]/.test(g.d))
    }
    const ys = l.groups.map((g) => g.box.y)
    assert.deepEqual([...ys].sort((a, b) => a - b), ys)
  }
  assert.equal(hubLayout(HUB_BREAK - 1, 500).vertical, true)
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
