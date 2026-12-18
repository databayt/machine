// Run: node --test src/components/docs/net-pure.test.ts
import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"

import { AGENTS } from "../chat/target-pure.ts"
import { LANE_RUN, runOf } from "./net-run.ts"
import { layout, onRoad, road } from "./net-layout.ts"
import { OFFERS } from "./stations/net-offers.fixture.ts"
import { actionsAt, tabsAt } from "./net-offers.ts"
import { isOff, picksAt, type PickId } from "./net-steps.ts"
import { CASE, isPrivate, settle, walk, type Agent, type Case, type Door, type Words } from "./net-pure.ts"
import type { FlowStep, Text } from "./config.ts"
import { MODELS } from "./models.ts"
import { CHAT_CHART } from "./stations/chat-chart.ts"
import { CHAT_DETAIL } from "./stations/chat-detail.ts"
import { LANES, MAP_TOOLS } from "./stations/lanes-table.ts"
import { CASES } from "./stations/net-cases.ts"
import { NET, NODES } from "./stations/net-layers.ts"
import { BLOCKS, DEPTS } from "./stations/net-scene.ts"
import { SCENARIOS } from "./stations/passes-scenarios.ts"

const SRC = join(import.meta.dirname, "..")
const json = (p: string): unknown => JSON.parse(readFileSync(join(SRC, p), "utf8"))
const ids = (c: Case) => walk(c).lit.map((l) => l.id)
const of = (id: string): Case => CASES.find((c) => c.id === id)!.of

const DOORS: Door[] = ["type", "hold", "live", "option", "newtab", "command", "stage"]
const WORDS: Words[] = ["open", "placed", "loose", "talk", "several", "formula", "skill"]
const WHO: Agent[] = ["kun", "codex", "opencode", "agy", "hermes", "seat"]
const both = [true, false]
/** Every combination of the controls that can change the road. */
function* every(): Generator<Case> {
  for (const door of DOORS) for (const dept of ["tech", "marketing"]) for (const words of WORDS) for (const agent of WHO)
    for (const free of both) for (const long of both) for (const record of both) for (const first of both) for (const repo of ["kun", null])
      for (const claude of ["ready", "limit", "mid"] as const) for (const haiku of both) for (const lane of ["fix", null]) yield { ...CASE, door, dept, words, agent, free, long, record, first, repo, claude, haiku, lane }
}

test("every node has an id, both languages that fit, real code, a card of the Chat chart and a real model", () => {
  const cards = new Set<string>()
  const collect = (steps: FlowStep[]): void => steps.forEach((s) => (cards.add(s.text.en), s.branches?.forEach((b) => collect(b.steps))))
  CHAT_CHART.forEach((p) => collect(p.steps))
  const all = NET.flatMap((l) => l.nodes)
  assert.equal(NODES.size, all.length)
  const text = (t: Text) => (assert.ok(t.en.trim()), assert.ok(!/[—–]/.test(t.en), t.en), assert.ok(t.ar.trim()))
  for (const l of NET) for (const n of l.nodes) {
    assert.ok(n.id.startsWith(`${l.id}:`), n.id)
    for (const t of [n.label, n.does, ...(n.where ? [n.where] : [])]) text(t)
    assert.ok(n.label.en.length <= 20 && n.label.ar.length <= 20, `${n.label.en} / ${n.label.ar}`)
    assert.ok(cards.has(n.card) && CHAT_DETAIL[n.card], `${n.id}: no card "${n.card}"`)
    if (n.model) assert.ok(MODELS[n.model], n.id)
    const [file, name] = n.code.split(" ") as [string, string]
    assert.ok(existsSync(join(SRC, file)), n.code)
    assert.match(readFileSync(join(SRC, file), "utf8"), new RegExp(`\\b${name}\\b`), n.code)
  }
})

test("the scenarios light every node, and no two take the same road", () => {
  const seen = new Set(CASES.flatMap((c) => ids(c.of)))
  assert.deepEqual([...NODES.keys()].filter((id) => !seen.has(id)), [])
  assert.equal(new Set(CASES.map((c) => c.id)).size, CASES.length)
  assert.equal(new Set(CASES.map((c) => JSON.stringify(walk(c.of)))).size, CASES.length)
  for (const c of CASES) for (const t of [c.label, c.say]) assert.ok(t.en.trim() && /[؀-ۿ]/.test(t.ar) && !/[—–]/.test(t.en), c.id)
})

test("a walk lights only nodes that exist, says why in both languages, and always ends", () => {
  for (const c of every()) {
    const w = walk(c)
    for (const l of w.lit) {
      assert.ok(NODES.has(l.id), l.id)
      assert.ok(l.weight > 0 && l.weight <= 1)
      assert.ok(l.why.en && /[؀-ۿ]/.test(l.why.ar) && !/[—–]/.test(l.why.en), l.id)
    }
    assert.ok(w.lit.some((l) => l.id.startsWith("end:")), JSON.stringify(c))
    assert.equal(w.stopped, w.lit.some((l) => l.id === "end:stop"))
    if (w.stopped) assert.ok(!w.lit.some((l) => l.id.startsWith("tool:")), JSON.stringify(c))
  }
})

test("private work never reaches another agent, a chat site, a free route or an issue it did not ask for", () => {
  for (const c of every()) {
    if (!isPrivate(c)) continue
    const lit = ids(c)
    for (const id of lit) assert.ok(!id.startsWith("who:") || id === "who:claude", `${id}: ${JSON.stringify(c)}`)
    assert.ok(!lit.includes("model:own"))
    if (c.record) assert.ok(!lit.includes("end:issue"), JSON.stringify(c))
    if (!c.long) assert.ok(!lit.includes("end:issue"))
  }
})

test("the lanes are kun's: the same ids and routes, and the model and effort of their engine lane", () => {
  const ENGINE: Record<string, [string, string]> = { research: ["sonnet", "low"], crm: ["sonnet", "medium"], judge: ["opus", "high"], work: ["opus", "medium"] }
  const { lanes } = json("gate/intents.fixture.json") as { lanes: { id: string; route: string; engine: string }[] }
  assert.deepEqual(Object.keys(LANE_RUN), lanes.map((l) => l.id))
  assert.deepEqual(LANES.map((l) => l.id), [...lanes.map((l) => l.id), "chat"])
  for (const l of lanes) {
    const run = LANE_RUN[l.id]!
    assert.deepEqual([run.route, run.model, run.effort], [l.route, ...ENGINE[l.engine]!], l.id)
    const says = LANES.find((x) => x.id === l.id)!.runs.en.toLowerCase()
    assert.ok(says.startsWith(`${run.model}, ${run.effort} effort`), `${l.id}: ${says}`)
  }
})

test("the departments, their parts and repos are the packs'", () => {
  const packs = json("gate/packs.fixture.json") as { department: string; repos: string[]; default_route: string }[]
  assert.deepEqual(DEPTS.map((d) => d.id).sort(), packs.map((p) => p.department).sort())
  for (const p of packs) {
    assert.deepEqual(DEPTS.find((d) => d.id === p.department)!.repos, p.repos, p.department)
    assert.equal(p.default_route, "plan", "a chat with no lane starts with a plan")
  }
  for (const repo of Object.keys(BLOCKS)) assert.ok(packs.some((p) => p.repos.includes(repo)))
  for (const a of AGENTS) if (a.driver !== "claude") assert.ok(NODES.has(`who:${a.driver}`), a.driver)
  for (const t of MAP_TOOLS) assert.ok(NODES.has(`tool:${t.id}`))
})

test("a pick wins over the lane, and the lane over the route", () => {
  assert.deepEqual(runOf({ ...CASE, model: "haiku" }, "fix"), { route: "do", model: "haiku", effort: "medium" })
  assert.deepEqual(runOf({ ...CASE, route: "plan" }, "fix"), { route: "plan", model: "opus", effort: "medium" })
  assert.deepEqual(runOf(CASE, null), { route: "plan", model: "opus", effort: "high" })
  assert.deepEqual(runOf({ ...CASE, words: "placed" }, "write"), { route: "plan", model: "sonnet", effort: "medium" })
})

test("the rules of the send path", () => {
  const no = (id: string, ...parts: string[]) => parts.forEach((p) => assert.ok(!ids(of(id)).some((x) => x.startsWith(p)), `${id} lights ${p}`))
  no("skill", "gate:", "reader:", "lane:", "end:ledger")
  no("stage", "gate:", "reader:", "lane:", "end:ledger")
  no("reply", "reader:", "check:formula")
  no("codex", "reader:", "pay:")
  no("status", "gate:", "who:", "model:")
  no("live", "gate:", "check:", "who:")
  no("talk", "who:")
  no("option", "lane:", "reader:")
  assert.ok(ids(of("mid")).includes("who:claude") && ids(of("mid")).includes("who:free"))
  assert.ok(ids({ ...of("two"), dept: "tech" }).includes("who:claude"), "a private department's jobs are not split into issues")
})

test("the walk agrees with the Passes page on where the words go", () => {
  const AS: Record<string, Partial<Case>> = {
    open: {}, placed: { words: "placed" }, loose: { words: "loose" }, offline: { words: "loose", haiku: false }, talk: { words: "talk" }, several: { words: "several" }, formula: { words: "formula" },
    reply: { first: false }, command: { door: "command" }, voice: { door: "hold" }, agent: { agent: "codex" }, seat: { agent: "seat" }, record: { record: true }, stop: { record: true, agent: "codex" },
    limit: { claude: "limit" }, wait: { record: true, claude: "limit" }, free: { free: true }, stage: { door: "stage", lane: null },
  }
  assert.deepEqual(Object.keys(AS).sort(), SCENARIOS.map((s) => s.id).sort())
  for (const s of SCENARIOS) {
    const lit = ids({ ...CASE, ...AS[s.id] })
    const has = (p: string) => lit.some((x) => x.startsWith(p))
    assert.equal(has("gate:"), !!s.on.gate, `${s.id}: gate`)
    assert.equal(has("reader:haiku") || has("reader:local"), !!s.on.reader, `${s.id}: reader`)
    assert.equal(has("reader:brief"), !!s.on.brief, `${s.id}: brief`)
    assert.equal(has("reader:split"), !!s.on.split, `${s.id}: split`)
    assert.equal(has("end:ledger"), !!s.on.ledger, `${s.id}: ledger`)
    const to = new Set([...(s.on.run ?? []), ...(s.on.fallback ?? [])])
    // A run that Claude cannot start is drawn by the Passes page as started; here it only waits or moves on.
    if (!s.on.fallback) assert.equal(has("who:claude"), to.has("claude"), `${s.id}: claude`)
    assert.equal(has("who:free"), to.has("free"), `${s.id}: free`)
    assert.equal(has("who:seat"), to.has("seat"), `${s.id}: seat`)
    assert.equal(has("who:codex"), to.has("agent"), `${s.id}: agent`)
  }
})

test("the layout: no two nodes overlap, Arabic is the mirror, and the road joins the lit layers", () => {
  const [en, ar] = [layout(NET, false), layout(NET, true)]
  const spots = [...en.boxes.values()].map((b) => `${b.x}/${b.y}`)
  assert.equal(new Set(spots).size, NODES.size)
  for (const [id, b] of en.boxes) {
    assert.ok(b.x >= 0 && b.x + 148 <= en.width && b.y + 30 <= en.height, id)
    assert.equal(ar.boxes.get(id)!.x, en.width - b.x - 148)
  }
  for (const c of CASES) {
    const { lit } = walk(c.of)
    const net = onRoad(NET, lit)
    const at = layout(net, false)
    const joined = new Set(road(net, at, false).flatMap((l) => [l.from, l.to]))
    const strong = lit.filter((l) => l.weight >= 0.5).map((l) => l.id)
    assert.deepEqual([...at.boxes.keys()].sort(), strong.sort(), `${c.id}: only the road is drawn`)
    for (const id of strong) assert.ok(joined.has(id), `${c.id}: ${id} hangs loose`)
  }
  assert.deepEqual(layout([], false).boxes.size, 0)
  assert.ok(layout([], false).width === 0 && layout([], false).height > 0)
})

test("every choice that counts has its select in a step that is on the road", () => {
  const ALL: PickId[] = ["words", "lane", "route", "agent", "model", "effort", "pay", "long", "claude", "at", "refine"]
  for (const raw of every()) {
    const c = settle(raw)
    const here = new Set(onRoad(NET, walk(c).lit).flatMap((l) => picksAt(l.id)))
    // Set to something, or able to change this road: either way it must be in reach, or the map is stuck there.
    const set: Partial<Record<PickId, boolean>> = { words: c.words !== "open" || !c.first, lane: c.lane !== null, agent: c.agent !== "kun", pay: c.free, long: c.long, claude: c.claude !== "ready" && c.agent === "kun" && !c.free && !c.long }
    for (const id of ALL) if (set[id] && !isOff(id, c, false)) assert.ok(here.has(id), `${id} out of reach: ${JSON.stringify(c)}`)
  }
})

test("every quick action and tab of every department walks to an end", () => {
  assert.deepEqual(Object.keys(OFFERS).sort(), DEPTS.map((d) => d.id).sort())
  for (const d of DEPTS) {
    const subs = [null, ...d.subs.map((s) => s.id)]
    const text = (t: Text) => assert.ok(t.en.trim() && t.ar.trim(), `${d.id}: ${JSON.stringify(t)}`)
    const seen = new Set<string>()
    for (const repo of [null, ...d.repos]) for (const sub of subs) {
      const at: Case = { ...CASE, dept: d.id, repo, sub, lane: null }
      for (const a of actionsAt(at)) {
        seen.add(a.id)
        text(a.label)
        assert.ok(!a.route || NODES.has(`route:${a.route}`), `${a.id}: route ${a.route}`)
        const lit = walk({ ...at, door: "option", action: a.id }).lit
        const has = (p: string) => lit.some((l) => l.id.startsWith(p))
        assert.equal(lit[0]!.value, a.label)
        assert.equal(has("gate:"), a.kind === "fill" || a.kind === "prompt", a.id)
        assert.equal(has("check:formula") && !has("reader:"), a.kind === "fill", a.id)
        assert.equal(has("who:"), a.kind === "fill" || a.kind === "prompt", a.id)
        if (a.route && has("who:")) assert.ok(has(`route:${a.route}`), a.id)
      }
      for (const x of tabsAt({ ...at, block: repo ? "x" : null })) {
        text(x.label)
        for (const g of x.groups) text(g.label), g.options.forEach((o) => text(o.label)), assert.ok(g.options.some((o) => o.id === g.first), `${d.id}.${x.id}.${g.key}`)
        assert.ok(walk({ ...at, block: repo ? "x" : null, tab: x.id }).lit.some((l) => l.id === "scene:tabs" && l.value), `${d.id}.${x.id}`)
      }
    }
    // With no sub picked every action of the repo shows, so none is out of reach.
    assert.equal(seen.size, OFFERS[d.id]!.actions.length, d.id)
  }
})

test("what no longer fits the place is let go", () => {
  const post: Case = { ...CASE, sub: "social", door: "option", action: "marketing.carousel.make", tab: "post", picks: { brand: "Mkan" } }
  assert.equal(settle(post).action, "marketing.carousel.make")
  const moved = settle({ ...post, dept: "tech" })
  assert.deepEqual([moved.action, moved.tab, moved.picks, moved.sub], [null, null, {}, null])
  assert.equal(settle({ ...post, door: "type" }).action, null)
})

test("a long run is held before the gate, and only what is typed or spoken can be one", () => {
  for (const c of every()) {
    const lit = ids(c)
    if (!lit.includes("pay:long")) continue
    assert.ok(!lit.some((id) => /^(gate|reader|lane|route):/.test(id)), JSON.stringify(c))
    assert.ok(!["option", "newtab", "stage", "command", "live"].includes(c.door), c.door)
  }
})

test("what Settings holds counts: your pick, then the fixed model, then the lane's own, then kun's", () => {
  const fix = { ...CASE, dept: "tech", lane: "fix" }
  const lanes = { fix: { model: "sonnet" as const, effort: "low" as const }, ask: { model: null, effort: "high" as const } }
  const of = (c: Partial<Case>) => runOf({ ...fix, ...c }, c.lane ?? "fix")
  assert.deepEqual(of({}), { route: "do", model: "opus", effort: "medium" })
  assert.deepEqual(of({ saved: { pin: null, lanes } }), { route: "do", model: "sonnet", effort: "low" })
  assert.deepEqual(of({ saved: { pin: "opus", lanes } }), { route: "do", model: "opus", effort: "low" })
  assert.deepEqual(of({ model: "haiku", effort: "high", saved: { pin: "opus", lanes } }), { route: "do", model: "haiku", effort: "high" })
  assert.deepEqual(of({ lane: "ask", saved: { pin: null, lanes } }), { route: "quick", model: "sonnet", effort: "high" })
})

test("the plan you pick pays for a long run, as the app passes it on", () => {
  const long = (free: boolean, dept: string) => ids({ ...CASE, dept, repo: "kun", long: true, free })
  assert.ok(long(true, "marketing").includes("who:free") && !long(true, "marketing").includes("pay:plan"))
  assert.ok(long(false, "marketing").includes("who:claude") && !long(false, "marketing").includes("pay:free"))
  assert.ok(long(false, "tech").includes("who:claude"))
  assert.ok(long(true, "tech").includes("end:stop"), "private work on Free is refused")
})
