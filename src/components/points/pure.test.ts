// node --test src/components/points/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { mine, parseSummary, pointsText, teamRows } from "./pure.ts"

const raw = {
  at: "2026-11-30T10:00:00Z",
  sprint: { number: 2, title: "Sprint 2", from: "2026-11-22", to: "2026-12-05", people: { sam: { name: "Sam", score: 4, tasks: [] } }, total: 4 },
  month: {
    month: "2026-11",
    people: { sam: { name: "Sam", score: 6, tasks: [] }, lina: { name: "Lina", score: 2.5, tasks: [] } },
    total: 8.5,
  },
  all: {
    from: "2026-01-01",
    people: { sam: { name: "Sam", score: 9, tasks: [] }, lina: { name: "Lina", score: 9, tasks: [] }, omar: { name: "Omar", score: 1, tasks: [] } },
    total: 19,
  },
}

test("parseSummary reads a summary and refuses what is not one", () => {
  const s = parseSummary(raw)
  assert.ok(s)
  assert.equal(s.sprint?.total, 4)
  assert.equal(s.all.people.omar.name, "Omar")
  assert.equal(parseSummary(null), null)
  assert.equal(parseSummary("x"), null)
  assert.equal(parseSummary([]), null)
  assert.equal(parseSummary({}), null)
  assert.equal(parseSummary({ at: "t" }), null)
})

test("parseSummary is tolerant: no sprint is null, a bad person is dropped, a bad number is 0", () => {
  const s = parseSummary({ sprint: null, month: { people: { a: { name: 3, score: "x" }, b: 7 }, total: "?" } })
  assert.ok(s)
  assert.equal(s.sprint, null)
  assert.deepEqual(s.month.people, { a: { name: "a", score: 0 } })
  assert.equal(s.month.total, 0)
  assert.deepEqual(s.all, { people: {}, total: 0 })
})

test("mine gives the three numbers, 0 when absent, and ignores login case", () => {
  const s = parseSummary(raw)!
  assert.deepEqual(mine(s, "sam"), { sprint: 4, month: 6, all: 9 })
  assert.deepEqual(mine(s, "Lina"), { sprint: 0, month: 2.5, all: 9 })
  assert.deepEqual(mine(s, "nobody"), { sprint: 0, month: 0, all: 0 })
  assert.deepEqual(mine(s, null), { sprint: 0, month: 0, all: 0 })
  assert.deepEqual(mine(parseSummary({ sprint: null, month: raw.month })!, "sam"), { sprint: 0, month: 6, all: 0 })
})

test("teamRows sorts by all time, then month, descending", () => {
  const rows = teamRows(parseSummary(raw)!)
  assert.deepEqual(rows.map((r) => r.login), ["sam", "lina", "omar"])
  assert.deepEqual(rows[0], { login: "sam", name: "Sam", sprint: 4, month: 6, all: 9 })
  assert.deepEqual(rows[2], { login: "omar", name: "Omar", sprint: 0, month: 0, all: 1 })
  assert.deepEqual(teamRows(parseSummary({ month: { people: {}, total: 0 } })!), [])
})

test("pointsText: English singular and plural", () => {
  assert.equal(pointsText(1, false), "1 point")
  assert.equal(pointsText(0, false), "0 points")
  assert.equal(pointsText(6.5, false), "6.5 points")
})

test("pointsText: the Arabic count forms", () => {
  assert.equal(pointsText(1, true), "نقطة واحدة")
  assert.equal(pointsText(2, true), "نقطتان")
  assert.equal(pointsText(3, true), "3 نقاط")
  assert.equal(pointsText(10, true), "10 نقاط")
  assert.equal(pointsText(11, true), "11 نقطة")
  assert.equal(pointsText(99, true), "99 نقطة")
  assert.equal(pointsText(0, true), "0 نقطة")
  assert.equal(pointsText(103, true), "103 نقاط")
  assert.equal(pointsText(100, true), "100 نقطة")
  assert.equal(pointsText(6.5, true), "6.5 نقطة")
})
