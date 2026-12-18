// Run: node --test src/components/docs/net-live.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import type { RecentRun } from "../gate/types.ts"
import { caseOf, toolOf, unsure, walkRun, walkSentence } from "./net-live.ts"
import { CASE } from "./net-pure.ts"
import type { Preview, Understood } from "./preview.ts"
import { NODES } from "./stations/net-layers.ts"

const read = (typed: string, over: Partial<Understood> | null = {}): Preview => ({
  typed, corrected: typed, fixes: [], request: "",
  understood: over && { picked: null, dept: "tech", formula: null, sub: null, route: "do", repo: null, category: null, filled: [], missing: [], loose: false, lane: "fix", laneScores: { fix: 3, check: 1, ask: 0 }, deptScores: { tech: 4, sales: 1, image: 0 }, why: [], ...over },
})
const at = (w: { lit: { id: string }[] }, id: string) => (w.lit as { id: string; weight: number; value?: { en: string } }[]).find((l) => l.id === id)

test("a sentence lights what the gate read, with its scores, and what lost stands by faintly", () => {
  const w = walkSentence(read("fix the attendance page in hogwarts", { sub: "web", repo: "hogwarts" }), CASE)
  assert.equal(at(w, "lane:fix")?.weight, 1)
  assert.equal(at(w, "lane:fix")?.value?.en, "3")
  assert.equal(at(w, "gate:tech")?.value?.en, "4")
  assert.equal(at(w, "scene:repo")?.value?.en, "hogwarts")
  for (const id of ["lane:check", "gate:sales"]) assert.ok(at(w, id)!.weight < 0.5, id)
  for (const id of ["lane:ask", "gate:image"]) assert.equal(at(w, id), undefined, id)
})

test("unsure words light no lane as chosen, and it says so", () => {
  const p = read("the thing from yesterday again", { lane: null, laneScores: { fix: 1, check: 1 } })
  assert.ok(unsure(p, CASE))
  assert.ok(walkSentence(p, CASE).lit.filter((l) => l.id.startsWith("lane:")).every((l) => l.weight < 0.5))
  assert.ok(!unsure(read("fix it all now"), CASE))
  assert.ok(!unsure(read("x", null), CASE), "nothing was read, so nothing is claimed")
})

test("the words decide the door, the kind and who is asked, by the chat's own rules", () => {
  assert.equal(caseOf(read("/status"), CASE).door, "command")
  assert.equal(caseOf(read("/check the page"), CASE).words, "skill")
  assert.equal(caseOf(read("ask Codex to review the page"), CASE).agent, "codex")
  assert.equal(caseOf(read("let's discuss ideas for the newsletter"), CASE).agent, "seat")
  assert.equal(caseOf(read("fix", { loose: true }), CASE).words, "loose")
  assert.equal(caseOf(read("debug the login", { formula: "tech.debug" }), CASE).words, "placed")
  assert.equal(caseOf(read("fix the page"), { ...CASE, agent: "hermes", model: "haiku" }).agent, "hermes", "your pick stands")
})

const run = (over: Partial<RecentRun> = {}): RecentRun => ({
  id: "1", ts: "", source: "typed", raw: "secret words", intent: "fix", refined: false, outcome: "ok",
  trace: {
    gate: { usedDept: "tech", repo: "kun", sub: null, fixes: [{ from: "a", to: "b" }], scores: { tech: 4, sales: 1 }, formula: null },
    front: { source: "haiku", kind: "delegate" },
    route: { driver: "claude", route: "do", model: "opus", effort: "medium" },
    fallbacks: [], tools: [{ name: "Bash" }, { name: "mcp__github__issue_read" }, { name: "mystery" }],
  },
  ...over,
})

test("a kept run lights what it wrote down and nothing else", () => {
  const w = walkRun(run())
  for (const id of ["door:type", "scene:dept", "scene:repo", "gate:words", "gate:tech", "gate:sales", "reader:haiku", "lane:fix", "route:do", "model:opus", "who:claude", "tool:code", "tool:github", "end:answer", "end:ledger"]) assert.ok(at(w, id), id)
  assert.equal(at(w, "model:opus")?.value?.en, "medium")
  assert.deepEqual(w.unknown, ["pay"], "who paid is not in a trace that never moved")
  for (const l of w.lit) assert.ok(NODES.has(l.id), l.id)
  assert.ok(!JSON.stringify(w).includes("secret"), "the words are never in the walk")
})

test("what was not recorded is named, never guessed", () => {
  const old = walkRun(run({ intent: null, trace: { gate: { usedDept: "marketing", scores: {} }, route: { driver: "codex", route: "plan", model: "gpt-6-luna" } } }))
  assert.deepEqual(old.unknown, ["lane", "pay"])
  assert.equal(at(old, "model:own")?.value?.en, "gpt-6-luna")
  assert.ok(at(old, "end:plan"))
  for (const trace of [null, {}, { gate: 3, route: "x", tools: {}, fallbacks: "y" }, []]) assert.ok(walkRun(run({ trace })).lit.length > 0)
})

test("a run that moved, a voice run, a failed one and an answered one", () => {
  const moved = walkRun(run({ source: "voice", outcome: "fail", trace: { route: { driver: "agy", route: "plan" }, fallbacks: [{ from: "Agy", to: "OmniRoute" }, { from: "OpenRouter", to: "Claude" }] } }))
  for (const id of ["door:hold", "write:whisper", "who:agy", "who:free", "pay:free", "who:claude", "end:stop"]) assert.ok(at(moved, id), id)
  assert.ok(moved.stopped)
  const talk = walkRun(run({ intent: null, trace: { gate: {}, front: { source: "haiku", kind: "answer" } } }))
  assert.ok(at(talk, "lane:chat") && !at(talk, "who:claude"))
  assert.deepEqual(talk.unknown, [])
})

test("a tool is put where it belongs, or nowhere", () => {
  const want: Record<string, string | null> = { Bash: "code", WebFetch: "web", "mcp__browser__browser_click": "browser", "mcp__Neon__run_sql": "database", "ChatGPT (web)": "seats", "mcp__hogwarts-support__search_kb": "knowledge", Skill: null, error: null }
  for (const [name, to] of Object.entries(want)) assert.equal(toolOf(name), to, name)
})
