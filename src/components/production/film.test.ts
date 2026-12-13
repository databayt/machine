// node --test src/components/production/film.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { defaultFilm, fillSlots, gateOf, lightOf, parseStatus, slugOf, stageFormula, withSource } from "./film.ts"
import type { FilmSummary } from "./types.ts"

// What `produce.mjs status <id> --json` prints today: a stage map of booleans, gates as null or { by, at }.
const TODAY = {
  id: "hogwarts-intro-introduction-v001",
  title: "hogwarts intro — introduction",
  status: "in-production",
  version: "V001",
  stages: { request: true, research: true, brief: true, script: true, storyboard: true, assets: true, visual: false, audio: false, edit: false, render: false, qa: false, approval: false, cdn: false, publish: false },
  gates: { script: { by: "abdout", at: "2026-11-21T15:26:18Z" }, look: null, version: null, publish: null },
}

test("today's status has 14 stages, six done, and 07 visual next", () => {
  const f = parseStatus(TODAY)!
  assert.equal(f.stages.length, 14)
  assert.equal(f.stages.filter((s) => s.done).length, 6)
  assert.equal(f.next?.name, "visual")
  assert.equal(f.next?.n, 7)
  assert.equal(f.slug, "intro-introduction")
  assert.deepEqual(f.gates.map((g) => [g.name, g.signed]), [["script", true], ["look", false], ["version", false], ["publish", false]])
})

test("stage cells may be objects with a status, or a list", () => {
  const a = parseStatus({ id: "x-a-b-v001", stages: { request: { status: "done", file: "01/r.json", at: "t" }, research: { status: "todo" } } })!
  assert.equal(a.stages[0]!.done, true)
  assert.equal(a.stages[0]!.file, "01/r.json")
  assert.equal(a.stages[1]!.done, false)
  const b = parseStatus({ id: "x-a-b-v001", stages: [{ name: "request", done: true }, { stage: "brief", status: "approved" }], next: "research" })!
  assert.deepEqual(b.stages.filter((s) => s.done).map((s) => s.name), ["request", "brief"])
  assert.equal(b.next?.name, "research")
})

test("a variant grid counts per stage", () => {
  const f = parseStatus({ ...TODAY, variants: ["sd-ar", "sd-en"], variantGrid: { "sd-ar": { audio: "done", edit: "todo" }, "sd-en": { audio: "todo", edit: "todo" } }, focus: ["sd-ar"] })!
  assert.deepEqual(f.variants, ["sd-ar", "sd-en"])
  assert.deepEqual(f.stages.find((s) => s.name === "audio")!.variants, { done: 1, total: 2 })
  assert.equal(f.stages.find((s) => s.name === "request")!.variants, null)
  assert.equal(f.lang, "ar")
})

test("junk is skipped, never thrown", () => {
  assert.equal(parseStatus(null), null)
  assert.equal(parseStatus({ stages: {} }), null)
  assert.equal(parseStatus("text"), null)
  const f = parseStatus({ id: "a-b-c-v001" })!
  assert.equal(f.stages.length, 14)
  assert.equal(f.next?.name, "request")
})

test("the default film is the latest, or the kept one", () => {
  const f = (id: string): FilmSummary => ({ id, title: id, brand: "hogwarts", slug: id, version: "", status: "", updated: "", next: null, focus: [] })
  const films = [f("hogwarts-promo-b-v001"), f("hogwarts-intro-a-v001")]
  assert.equal(defaultFilm(films), "hogwarts-promo-b-v001")
  assert.equal(defaultFilm(films, "hogwarts-intro-a-v001"), "hogwarts-intro-a-v001")
  assert.equal(defaultFilm(films, "gone"), "hogwarts-promo-b-v001")
  assert.equal(defaultFilm([]), null)
})

test("slugs drop the brand and the version", () => {
  assert.equal(slugOf("hogwarts-intro-introduction-v001", "hogwarts"), "intro-introduction")
  assert.equal(slugOf("mkan-reel-homes-v002"), "reel-homes")
})

test("a stage names its formula and a source joins the slots", () => {
  assert.equal(stageFormula("visual"), "video.stage.visual", "no list: the old layout's name")
  assert.deepEqual(withSource({ project: "f" }, "/v/a.mp4"), { project: "f", source: "/v/a.mp4" })
  assert.deepEqual(withSource({ project: "f" }, null), { project: "f" })
})

test("a gate sits on the stage it signs off", () => {
  const f = parseStatus(TODAY)!
  assert.equal(gateOf(f, "script")?.signed, true)
  assert.equal(gateOf(f, "visual")?.name, "look")
  assert.equal(gateOf(f, "visual")?.signed, false)
  assert.equal(gateOf(f, "approval")?.name, "version")
  assert.equal(gateOf(f, "render"), null)
})

test("a stage's formula is the listed one whose header names the stage, whichever layout kun has", () => {
  const newer = [{ id: "video.script.brief", stage: "brief" }, { id: "video.edit.visual", stage: "visual" }, { id: "video.production.spec", stage: null }]
  assert.equal(stageFormula("visual", newer), "video.edit.visual")
  assert.equal(stageFormula("brief", newer), "video.script.brief")
  assert.equal(stageFormula("visual", [{ id: "video.stage.visual", stage: "visual" }]), "video.stage.visual")
  assert.equal(stageFormula("render", newer), "video.stage.render", "a stage the list lacks falls back")
  assert.equal(stageFormula("visual", []), "video.stage.visual")
})

test("the film is pinned for film formulas of either layout", () => {
  for (const id of ["video.production.qa", "video.edit.blender-order", "video.production.look-gate", "video.production.continue", "video.production.spec"])
    assert.deepEqual(fillSlots(id, {}, { project: "f-1" }), { project: "f-1" }, id)
  assert.deepEqual(fillSlots("video.production.plan", {}, { project: "f-1" }), {})
})

test("a fill gets the film for film formulas only, and the attached video when there is one", () => {
  const known = { project: "f-1", source: "/v/promo.mp4" }
  assert.deepEqual(fillSlots("video.stage.visual", {}, known), { project: "f-1", source: "/v/promo.mp4" })
  assert.deepEqual(fillSlots("video.order.capture", { scene: "s1" }, known), { scene: "s1", project: "f-1", source: "/v/promo.mp4" })
  assert.deepEqual(fillSlots("video.film.continue", {}, { project: "f-1" }), { project: "f-1" })
  // a new film is not pinned to the open one
  assert.deepEqual(fillSlots("video.film.run", {}, { project: "f-1" }), { project: "f-1" })
  assert.deepEqual(fillSlots("video.spec.stage", { stage: "visual" }, { project: "f-1" }), { stage: "visual", project: "f-1" })
  assert.deepEqual(fillSlots("video.film.plan", {}, known), { source: "/v/promo.mp4" })
  assert.deepEqual(fillSlots("video.film.plan", {}, { project: "f-1" }), {})
  // the caller's own values win
  assert.deepEqual(fillSlots("video.stage.qa", { project: "other", source: "/x.mp4" }, known), { project: "other", source: "/x.mp4" })
  assert.deepEqual(fillSlots("video.stage.qa"), {})
})

test("a stage's light: green done, orange next, red failed, grey not started", () => {
  const base = { n: 1, name: "qa", file: null, at: null, variants: null, locked: false }
  assert.equal(lightOf({ ...base, done: true, failed: false }, false), "green")
  assert.equal(lightOf({ ...base, done: false, failed: false }, true), "orange")
  assert.equal(lightOf({ ...base, done: false, failed: true }, true), "red")
  assert.equal(lightOf({ ...base, done: false, failed: false }, false), "grey")
})

test("a stage is locked when the status's locks (or its stage_list entry) say so", () => {
  const f = parseStatus({ ...TODAY, locks: { script: { by: "abdout", at: "x" } }, stage_list: [{ name: "visual", locked: true }] })!
  const by = (n: string) => f.stages.find((s) => s.name === n)!.locked
  assert.equal(by("script"), true)
  assert.equal(by("visual"), true)
  assert.equal(by("audio"), false)
  assert.equal(parseStatus(TODAY)!.stages.every((s) => !s.locked), true, "an older kun has no locks")
})
