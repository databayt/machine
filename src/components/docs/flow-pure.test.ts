import assert from "node:assert/strict"
import { test } from "node:test"

import { PAGES, type FlowStep } from "./config.ts"
import { layout, layoutPhases, type Layout } from "./flow-pure.ts"

const S = (kind: FlowStep["kind"], en: string, branches?: [string, FlowStep[]][]): FlowStep => ({ kind, text: { en, ar: en }, ...(branches ? { branches: branches.map(([l, steps]) => ({ label: { en: l, ar: l }, steps })) } : {}) })
/** Each leg as its cards' texts, with the side answers in brackets. */
const shape = (l: Layout): string[] => l.legs.map((leg) => leg.map((r) => r.node.step.text.en + (r.sides.length ? `[${r.sides.map((s) => shape(s).join("/")).join("|")}]` : "")).join(" "))
const ids = (l: Layout): string[] => l.legs.flat().flatMap((r) => [r.node.id, ...r.sides.flatMap(ids)])

test("a path reads down one column, and a long one starts again at the top of the next", () => {
  assert.deepEqual(shape(layout([S("start", "a"), S("step", "b"), S("step", "c"), S("end", "d")])), ["a b c d"])
  const five = layout([S("start", "a"), S("step", "b"), S("step", "c"), S("step", "d"), S("end", "e")])
  assert.deepEqual(shape(five), ["a b c", "d e"])
  assert.deepEqual(five.edges.map((e) => e.kind), ["path", "path", "turn", "path"])
})

test("the path follows the answer that goes on; the others stand beside the question", () => {
  const l = layout([S("start", "a"), S("ask", "q", [["yes", [S("step", "y")]], ["no", [S("end", "x")]]]), S("ask", "r", [["no", [S("end", "z")]], ["yes", [S("end", "w")]]])])
  assert.deepEqual(shape(l), ["a q[x] y", "r[z] w"])
  assert.deepEqual(l.exits, [])
  assert.equal(l.edges.find((e) => e.from === "n1" && e.kind === "path")?.label?.en, "yes")
})

test("a side answer that goes on meets the path before the card after its question's answer", () => {
  const l = layout([S("ask", "q", [["no", [S("step", "x")]], ["yes", [S("step", "y")]]]), S("end", "z")])
  const join = l.edges.filter((e) => e.kind === "join")
  assert.equal(join.length, 1)
  assert.equal(join[0].to, "n1")
})

test("every flowchart of the guide: each card once, and every card but the first is reached", () => {
  for (const p of PAGES) for (const b of p.blocks) {
    if (!b.flow && !b.phases) continue
    const l = b.phases ? layoutPhases(b.phases) : layout(b.flow!)
    const all = ids(l)
    const count = (steps: FlowStep[]): number => steps.reduce((n, s) => n + 1 + (s.branches ?? []).reduce((m, x) => m + count(x.steps), 0), 0)
    assert.equal(all.length, count(b.phases?.flatMap((x) => x.steps) ?? b.flow!), p.id)
    assert.equal(new Set(all).size, all.length, p.id)
    const reached = new Set(l.edges.map((e) => e.to))
    for (const id of all) assert.ok(id === l.entry || reached.has(id), `${p.id}: ${id} is not reached`)
  }
})

test("a chart in parts: one path through them all, and every part starts a column with its name", () => {
  const head = (s: string) => ({ en: s, ar: s })
  const l = layoutPhases([{ head: head("one"), steps: [S("start", "a"), S("step", "b")] }, { head: head("two"), steps: [S("ask", "q", [["no", [S("end", "x")]], ["yes", [S("step", "y")]]])] }, { head: head("three"), steps: [S("end", "z")] }])
  assert.deepEqual(shape(l), ["a b", "q[x] y", "z"])
  assert.deepEqual(Object.entries(l.heads!).map(([i, t]) => [i, t.en]), [["0", "one"], ["1", "two"], ["2", "three"]])
  assert.deepEqual(l.edges.map((e) => e.kind), ["path", "turn", "side", "path", "turn"])
})
