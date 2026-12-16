// Run: node --test src/components/docs/passes-pure.test.ts
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { parseCommand } from "../chat/command-parse.ts"
import { privacyStop } from "../chat/private-pure.ts"
import { routeBySeat } from "../chat/seat-route-pure.ts"
import { KUN, mentionTarget, type TargetRow } from "../chat/target-pure.ts"
import { severalJobs } from "../front/several.ts"
import { darkPasses, leaves, litPasses, litScenario, sceneOf } from "./passes-map-pure.ts"
import { SCENARIOS } from "./stations/passes-scenarios.ts"
import { NETS, PASSES, type NetId, type PassId } from "./stations/passes-table.ts"

const runs = (id: string, pass: PassId) => !!sceneOf(id).on[pass]
/** The words in quotes: what the scenario says is sent. */
const said = (id: string) => sceneOf(id).say.en.match(/“([^”]+)”/)![1]!

test("every pass runs in some scenario and is skipped in another, and every place is reached", () => {
  for (const p of PASSES) {
    assert.ok(SCENARIOS.some((s) => s.on[p.id]), `${p.id} never runs`)
    if (p.id !== "privacy") assert.ok(SCENARIOS.some((s) => !s.on[p.id]), `${p.id} is never skipped`)
  }
  for (const n of NETS) assert.ok(SCENARIOS.some((s) => Object.values(s.on).some((to) => to.includes(n.id))), `${n.id} is never reached`)
})

test("no two scenarios light the same map", () => {
  const maps = SCENARIOS.map((s) => JSON.stringify(litPasses(s).map((l) => [l.pass.id, l.nets.map((n) => n.id)])))
  assert.equal(new Set(maps).size, maps.length)
})

test("every text has both languages, and a label fits its node", () => {
  const all = [
    ...SCENARIOS.flatMap((s) => [s.label, s.say, s.ends]),
    ...PASSES.flatMap((p) => [p.label, p.does, p.when]),
    ...NETS.map((n) => n.gets),
  ]
  for (const t of all) {
    assert.ok(t.en.trim())
    assert.match(t.ar, /[؀-ۿ]/, t.ar)
    assert.ok(!/[—–]/.test(t.en), t.en)
  }
  const fits = (l: { en: string; ar: string }, n: number) => assert.ok(l.en.length <= n && l.ar.length <= n, `${l.en} / ${l.ar}`)
  for (const s of SCENARIOS) fits(s.label, 20)
  for (const p of PASSES) fits(p.label, 16)
  for (const n of NETS) fits(n.label, 22)
})

test("the rules of the send path hold in every scenario", () => {
  for (const s of SCENARIOS) {
    const on = (p: PassId) => !!s.on[p]
    assert.ok(on("privacy"), s.id)
    for (const p of ["data", "setup"] as const) assert.equal(on(p), on("run"), `${s.id}: ${p} goes with the run`)
    assert.equal(on("ledger"), on("gate"), `${s.id}: the gate writes the ledger`)
    assert.equal(on("lane"), on("prompt"), `${s.id}: the lane and the prompt go together`)
    if (on("reader") || on("prompt")) assert.ok(on("gate") && on("target"), s.id)
    if (on("split")) assert.ok(on("reader") && !on("run"), s.id)
    if (on("fallback")) assert.ok(on("run"), s.id)
    if (on("command")) assert.ok(!on("gate"), s.id)
  }
})

test("a private scenario reaches no other agent, chat site or free route", () => {
  const away: NetId[] = ["agent", "seat", "free", "github"]
  for (const id of ["record", "stop", "wait"]) for (const to of Object.values(sceneOf(id).on)) assert.ok(!to.some((n) => away.includes(n)), id)
  assert.deepEqual(leaves(sceneOf("stop")), [])
  assert.deepEqual(leaves(sceneOf("command")), [])
})

test("the example words do in the code what the scenario says", () => {
  const rows = [
    { target: "agent:codex", group: "agent", name: "Codex" },
    { target: "seat:chatgpt", group: "seat", name: "ChatGPT" },
  ] as unknown as TargetRow[]
  assert.equal(mentionTarget(said("agent"), rows), "agent:codex")
  assert.equal(routeBySeat(said("seat"), KUN, rows), "seat:chatgpt")
  for (const id of ["open", "loose", "talk"]) {
    assert.equal(mentionTarget(said(id), rows), null, id)
    assert.equal(routeBySeat(said(id), KUN, rows), null, id)
    assert.equal(severalJobs(said(id)), false, id)
  }
  assert.ok(severalJobs(said("several")))
  assert.equal(parseCommand(said("command"), new Set())?.name, "status")
  assert.equal(privacyStop({ priv: true, target: "agent:codex" }), "agent")
  assert.equal(privacyStop({ priv: true, target: KUN }), null)
  assert.ok(!runs("agent", "reader") && !runs("seat", "reader"))
})

test("the map: dark passes are dark, the road joins the ones that run, and only a reached place is lit", () => {
  for (const s of SCENARIOS) {
    const lit = litScenario(s.id)
    assert.equal(lit.stages.filter((x) => x.glow).length, litPasses(s).length)
    assert.equal(litPasses(s).length + darkPasses(s).length, PASSES.length)
    assert.equal(lit.roads.filter((r) => r.kind === "spine").length, litPasses(s).length - 1)
    const reached = new Set(lit.roads.filter((r) => r.kind === "tool").map((r) => r.to.slice(5)))
    assert.deepEqual(new Set(lit.tools.filter((x) => x.glow).map((x) => x.id)), reached)
  }
  assert.equal(litScenario("nope").lanes.find((l) => l.picked)!.id, SCENARIOS[0]!.id)
})

test("the examples that leave your own Claude name Marketing only, whose data is our own: a private department would be refused", () => {
  const packs = JSON.parse(readFileSync(new URL("../gate/packs.fixture.json", import.meta.url), "utf8")) as { department: string; keywords: { en: string[] } }[]
  for (const id of ["open", "agent", "seat", "limit", "free"]) {
    const words = ` ${said(id).toLowerCase()} `
    const named = packs.filter((p) => p.keywords.en.some((k) => words.includes(` ${k} `))).map((p) => p.department)
    assert.deepEqual(named, ["marketing"], id)
  }
})
