// node --test src/components/production/network-pure.test.ts
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { parseStatus } from "./film.ts"
import { type LitInput, brandOfRepo, filmLights, inProgress, laneOfFilm, lightUp, parseGraph, pulseStage, toolLight } from "./network-pure.ts"
import type { FilmSummary } from "./types.ts"

const graph = parseGraph(JSON.parse(readFileSync(new URL("./network.fixture.json", import.meta.url), "utf8")))!
const STAGES = graph.stages.map((s) => s.key)

const row = (id: string, slug: string, over: Partial<FilmSummary> = {}): FilmSummary => ({ id, title: id, brand: "hogwarts", slug, version: "V001", status: "in-production", updated: "", next: null, focus: [], ...over })
const stagesDone = (n: number) => Object.fromEntries(STAGES.map((k, i) => [k, i < n]))
const input = (over: Partial<LitInput> = {}): LitInput => ({ graph, repo: "hogwarts", films: [], films_status: {}, selected: null, ready: null, busy: false, open: null, picked: null, ...over })

test("the fixture graph parses; junk does not", () => {
  assert.equal(graph.stages.length, 14)
  assert.deepEqual(graph.brands[0]!.lanes, ["introduction", "tutorial", "promo", "tip"])
  assert.equal(parseGraph(null), null)
  assert.equal(parseGraph({ stages: [], routes: {} }), null)
  assert.equal(parseGraph({ stages: [{ key: "a" }], routes: { "x/y": [{ stage: "a" }] } })!.stages[0]!.label.ar, "a")
})

test("a repo maps to its brand, a slug to its longest lane", () => {
  assert.equal(brandOfRepo(graph, "hogwarts")?.id, "hogwarts")
  assert.equal(brandOfRepo(graph, "nope"), null)
  assert.equal(laneOfFilm("tutorial-finance", ["tutorial", "tip"]), "tutorial")
  assert.equal(laneOfFilm("whats-new-x", ["whats", "whats-new"]), "whats-new")
  assert.equal(laneOfFilm("tipping", ["tip"]), null)
  assert.equal(laneOfFilm("tip", ["tip"]), "tip")
})

test("a finished film is not in progress", () => {
  assert.equal(inProgress(row("a", "x", { status: "in-production" })), true)
  assert.equal(inProgress(row("a", "x", { status: "Approved" })), false)
})

test("a list row lights done before next, orange at next; a full status wins and shows red", () => {
  const a = filmLights(row("h-t-f-v001", "tutorial-f", { next: "script" }), null, STAGES)
  assert.deepEqual([a.get("brief"), a.get("script"), a.get("assets")], ["green", "orange", "grey"])
  const full = parseStatus({ id: "h-t-f-v001", stages: { ...stagesDone(5), qa: "failed" }, next: "visual" })!
  const b = filmLights(row("h-t-f-v001", "tutorial-f"), full, STAGES)
  assert.deepEqual([b.get("storyboard"), b.get("visual"), b.get("qa")], ["green", "orange", "red"])
})

test("a film mid-route glows its lane, its stages and its tools", () => {
  const f = row("hogwarts-tutorial-finance-v001", "tutorial-finance", { next: "visual" })
  const lit = lightUp(input({ films: [f], selected: f.id }))!
  const lane = (id: string) => lit.lanes.find((l) => l.id === id)!
  assert.deepEqual([lane("tutorial").glow, lane("tutorial").films, lane("promo").glow], [true, 1, false])
  assert.equal(lit.brand.glow, true)
  const st = (k: string) => lit.stages.find((s) => s.key === k)!
  assert.deepEqual([st("assets").light, st("visual").light, st("audio").light], ["green", "orange", "grey"])
  assert.equal(st("visual").glow, true)
  const road = (a: string, b: string) => lit.roads.find((r) => r.from === a && r.to === b)!
  assert.equal(road("brand:hogwarts", "lane:tutorial").glow, true)
  assert.equal(road("brand:hogwarts", "lane:promo").glow, false)
  assert.equal(road("lane:tutorial", "stage:request").glow, true)
  assert.equal(road("stage:script", "stage:storyboard").light, "green")
  assert.equal(road("stage:visual", "stage:audio").glow, true)
  assert.ok(lit.tools.find((t) => t.id === "shoot")!.glow)
  assert.equal(lit.tools.find((t) => t.id === "blender")!.glow, false)
})

test("with no film nothing glows; a tapped lane shows its route and lights nothing", () => {
  const none = lightUp(input())!
  assert.ok(none.stages.every((s) => !s.glow && s.light === "grey"))
  assert.equal(none.brand.glow, false)
  const picked = lightUp(input({ picked: "promo" }))!
  assert.equal(picked.lanes.find((l) => l.id === "promo")!.picked, true)
  assert.ok(picked.stages.every((s) => s.glow === (s.key !== "research") && s.light === "grey"))
  assert.equal(lightUp(input({ picked: "not-a-lane" }))!.brand.glow, false)
  assert.equal(lightUp(input({ repo: "nope" })), null)
})

test("a failed stage is red and so is the road into it", () => {
  const f = row("hogwarts-promo-x-v001", "promo-x")
  const full = parseStatus({ id: f.id, stages: { ...stagesDone(10), qa: "failed" }, next: "qa" })!
  const lit = lightUp(input({ films: [f], films_status: { [f.id]: full }, selected: f.id }))!
  assert.equal(lit.stages.find((s) => s.key === "qa")!.light, "red")
  assert.equal(lit.roads.find((r) => r.from === "stage:render" && r.to === "stage:qa")!.light, "red")
})

test("the worse light wins across films", () => {
  const a = row("hogwarts-promo-a-v001", "promo-a", { next: "script" })
  const b = row("hogwarts-tip-b-v001", "tip-b", { next: "audio" })
  const lit = lightUp(input({ films: [a, b] }))!
  const st = (k: string) => lit.stages.find((s) => s.key === k)!.light
  assert.deepEqual([st("brief"), st("script"), st("storyboard"), st("audio")], ["green", "orange", "green", "orange"])
})

test("pulse: the open stage while busy, else the open film's next, else nothing", () => {
  const f = row("hogwarts-promo-a-v001", "promo-a", { next: "script" })
  const base = input({ films: [f], selected: f.id })
  assert.equal(pulseStage(base), null)
  assert.equal(pulseStage({ ...base, busy: true }), "script")
  assert.equal(pulseStage({ ...base, busy: true, open: { film: f.id, stage: "assets" } }), "assets")
  const lit = lightUp({ ...base, busy: true, open: { film: f.id, stage: "assets" } })!
  assert.deepEqual(lit.stages.filter((s) => s.pulse).map((s) => s.key), ["assets"])
  assert.equal(lit.roads.find((r) => r.to === "stage:assets" && r.kind === "spine")!.pulse, true)
  assert.equal(lit.tools.filter((t) => t.pulse).length, 1)
})

test("tools: lit when ready, amber when paid and not set up, dark when a free tool is missing, off when off the line", () => {
  const t = (id: string) => graph.tools[id]!
  assert.equal(toolLight(t("blender"), null), "lit")
  assert.equal(toolLight(t("blender"), { blender: false }), "dark")
  assert.equal(toolLight(t("higgs"), { higgs: true }), "lit")
  assert.equal(toolLight(t("higgs"), { higgs: false }), "amber")
  assert.equal(toolLight(t("higgs"), null), "amber")
  assert.equal(toolLight(t("remotion"), null), "off")
  const lit = lightUp(input({ ready: { higgs: true } }))!
  assert.equal(lit.tools.find((x) => x.id === "higgs")!.light, "lit")
  assert.equal(lit.tools.find((x) => x.id === "fal")!.light, "amber")
})
