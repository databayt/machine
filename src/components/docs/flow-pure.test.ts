import assert from "node:assert/strict"
import { test } from "node:test"

import { PAGES, type FlowStep } from "./config.ts"
import { layout, perColumn, type Layout } from "./flow-pure.ts"

const S = (kind: FlowStep["kind"], en: string, branches?: [string, FlowStep[]][]): FlowStep => ({ kind, text: { en, ar: en }, ...(branches ? { branches: branches.map(([l, steps]) => ({ label: { en: l, ar: l }, steps })) } : {}) })
const shape = (l: Layout): unknown[] => l.columns.map((c) => (c.kind === "stack" ? `${c.up ? "up" : "down"}${c.nodes.length}` : c.rows.map(shape)))
const ids = (l: Layout): string[] => l.columns.flatMap((c) => (c.kind === "stack" ? c.nodes.map((n) => n.id) : c.rows.flatMap(ids)))

test("a straight path stacks, and turns up into the next column when it is long", () => {
  assert.deepEqual([1, 3, 4, 5, 6, 8].map(perColumn), [1, 3, 3, 3, 3, 4])
  assert.deepEqual(shape(layout([S("start", "a"), S("step", "b"), S("end", "c")])), ["down3"])
  const five = layout([S("start", "a"), S("step", "b"), S("step", "c"), S("step", "d"), S("end", "e")])
  assert.deepEqual(shape(five), ["down3", "up2"])
  assert.deepEqual(five.edges.map((e) => e.down), [true, true, false, true])
})

test("answers stack beside their question, and the path runs on under the one that goes on", () => {
  const l = layout([S("start", "a"), S("ask", "q", [["yes", [S("step", "y")]], ["no", [S("end", "x")]]]), S("ask", "r", [["no", [S("end", "z")]], ["yes", [S("fail", "w")]]])])
  assert.deepEqual(shape(l), ["down2", [["down1"], ["down2"]], [["down1"], ["down1"]]])
  assert.deepEqual(l.exits, [])
  assert.equal(l.edges.filter((e) => e.to === "n2").length, 1, "only the open answer goes on")
})

test("every flowchart of the guide: each card once, every card but the first is reached", () => {
  for (const p of PAGES) for (const b of p.blocks) {
    if (!b.flow) continue
    const l = layout(b.flow)
    const all = ids(l)
    assert.equal(new Set(all).size, all.length, p.id)
    const reached = new Set(l.edges.map((e) => e.to))
    for (const id of all) assert.ok(id === l.entry || reached.has(id), `${p.id}: ${id} is not reached`)
    for (const e of l.edges) assert.ok(all.includes(e.from) && all.includes(e.to), p.id)
  }
})
