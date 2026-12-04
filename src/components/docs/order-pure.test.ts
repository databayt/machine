import assert from "node:assert/strict"
import { test } from "node:test"

import { barPct, chainLayout, columnsOf, COVERAGE, dagLayout, depthOf, DEPTS, dumbbellPos, EXAMPLES, FORMULA_MAX, gridLayout, ISSUES, issueUrl, isAlarm, litSet, REAL_VARIANTS, STATIONS, STEPS, topScores, wrapText } from "./order-pure.ts"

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

test("gate examples: the winner is first, ties keep pack order, the Arabic one is marked rtl", () => {
  for (const e of EXAMPLES) assert.equal(topScores(e)[0][0], e.out)
  assert.deepEqual(topScores(EXAMPLES[0]).slice(0, 2), [["rnd", 6], ["tech", 3]])
  assert.equal(topScores(EXAMPLES[1]).length, 4)
  assert.ok(EXAMPLES[2].rtl && /[؀-ۿ]/.test(EXAMPLES[2].text))
  assert.equal(barPct(6), 100)
  assert.equal(barPct(3), 50)
  assert.equal(barPct(99), 100)
})

test("coverage dumbbells put 'after' to the right of 'before'", () => {
  for (const d of COVERAGE) {
    const p = dumbbellPos(d)
    assert.ok(p.b > p.a && p.span === p.b - p.a && p.b <= 100)
  }
  assert.equal(Math.round(dumbbellPos(COVERAGE[1]).b), 83)
})

test("eight departments, nineteen subs, 86 formulas", () => {
  assert.equal(DEPTS.length, 8)
  assert.equal(DEPTS.reduce((n, d) => n + d.subs.length, 0), 19)
  assert.equal(DEPTS.reduce((n, d) => n + d.formulas, 0), 86)
  assert.equal(Math.max(...DEPTS.map((d) => d.formulas)), FORMULA_MAX)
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

test("variant grid: 2,000 cells fit the box; exactly 430 are lit, the same every time", () => {
  const g = gridLayout(800, 300)
  assert.ok(g.cols * g.rows >= 2000 && g.cols * g.cell <= 800 + 0.001 && g.rows * g.cell <= 300 + 0.001)
  const a = litSet()
  assert.equal(a.size, REAL_VARIANTS)
  assert.deepEqual([...a], [...litSet()])
  assert.ok([...a].every((i) => i >= 0 && i < 2000))
})

test("a lane failing more than 10% is an alarm; issue links point at kun", () => {
  assert.ok(isAlarm(90.3) && isAlarm(10.1) && !isAlarm(10) && !isAlarm(2.3))
  assert.deepEqual(ISSUES.map((i) => i.n), [249, 250, 251, 252, 253, 256, 260])
  assert.equal(issueUrl(260), "https://github.com/databayt/kun/issues/260")
})
