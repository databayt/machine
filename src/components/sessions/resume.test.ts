import assert from "node:assert/strict"
import { test } from "node:test"

import { applyFilter, blockOf, chipRows, filterSessions, groupBy, isFailure, relativeTime, runQueue } from "./resume-pure.ts"
import type { Session } from "./types.ts"

test("relative time reads in the person's language", () => {
  assert.equal(relativeTime(1000 - 300, 1000, false), "5 minutes ago")
  assert.equal(relativeTime(1000 - 7200, 1000, false), "2 hours ago")
  assert.equal(relativeTime(1000, 1000, false), "now")
  assert.match(relativeTime(1000 - 300, 1000, true), /دقائق/)
})

test("search matches title, department and repo, case-insensitively", () => {
  const rows = [
    { title: "Fix Login", department: "tech", repo: "hogwarts" },
    { title: "Reel", department: "video", repo: null },
  ]
  assert.deepEqual(filterSessions(rows, "login"), [rows[0]])
  assert.deepEqual(filterSessions(rows, "VIDEO"), [rows[1]])
  assert.deepEqual(filterSessions(rows, "hogw"), [rows[0]])
  assert.equal(filterSessions(rows, "  ").length, 2)
  assert.equal(filterSessions(rows, "zzz").length, 0)
})

test("an error event or a done with ok false is a failure", () => {
  assert.equal(isFailure({ kind: "error" }), true)
  assert.equal(isFailure({ kind: "done", ok: false }), true)
  assert.equal(isFailure({ kind: "done", ok: true }), false)
  assert.equal(isFailure({ kind: "text" }), false)
})

test("the queue never runs more than the limit at once and runs every item", async () => {
  let live = 0
  let peak = 0
  const done: number[] = []
  const left = await runQueue([1, 2, 3, 4, 5], 2, async (n) => {
    live++
    peak = Math.max(peak, live)
    await new Promise((r) => setTimeout(r, 5))
    live--
    done.push(n)
  })
  assert.equal(peak, 2)
  assert.deepEqual(done.sort(), [1, 2, 3, 4, 5])
  assert.deepEqual(left, [])
})

test("cancelling drops the queued items and returns them", async () => {
  let stop = false
  const ran: number[] = []
  const left = await runQueue([1, 2, 3, 4], 1, async (n) => {
    ran.push(n)
    if (n === 2) stop = true
  }, () => stop)
  assert.deepEqual(ran, [1, 2])
  assert.deepEqual(left, [3, 4])
})

const mk = (id: string, o: Partial<Session> & { at: number }): Session =>
  ({ id, title: id, department: "tech", repo: null, driver: "claude", created_at: o.at, updated_at: o.at, ...o }) as Session

const NAMES = { hogwarts: ["admission", "finance"], mkan: ["booking"] }
const NOW = 1_800_000_000
const rows: Session[] = [
  mk("a", { at: NOW - 10, repo: "hogwarts", block: "admission", department: "tech", sub: "backend" }),
  mk("b", { at: NOW - 20, repo: "hogwarts", title: "Fix finance report", department: "tech" }),
  mk("c", { at: NOW - 30, repo: "hogwarts", title: "random", department: "sales", sub: "outreach" }),
  mk("d", { at: NOW - 5, repo: "mkan", title: "booking flow", department: "tech", sub: "backend" }),
  mk("e", { at: NOW - 1, department: "video" }),
  mk("f", { at: NOW - 40, repo: "hogwarts", block: "admission", department: "tech" }),
]

test("blockOf prefers the saved block, else infers it from the title", () => {
  assert.equal(blockOf(rows[0]!, NAMES), "admission")
  assert.equal(blockOf(rows[1]!, NAMES), "finance")
  assert.equal(blockOf(rows[2]!, NAMES), null)
  assert.equal(blockOf(rows[4]!, NAMES), null)
})

test("block view groups by repo › block, newest group first, newest row first", () => {
  const g = groupBy("block", rows, NAMES, NOW)
  assert.deepEqual(g.map((x) => x.key), ["", "mkan›booking", "hogwarts›admission", "hogwarts›finance", "hogwarts›"])
  assert.deepEqual(g[2]!.rows.map((s) => s.id), ["a", "f"])
  assert.equal(g[0]!.repo, null)
  assert.equal(g[4]!.block, null)
})

test("department view groups by department › sub", () => {
  const g = groupBy("department", rows, NAMES, NOW)
  assert.deepEqual(g.map((x) => x.key), ["video›", "tech›backend", "tech›", "sales›outreach"])
  assert.deepEqual(g[1]!.rows.map((s) => s.id), ["d", "a"])
})

test("day view is the day grouping", () => {
  const g = groupBy("day", rows, NAMES, NOW)
  assert.ok(g.length >= 1)
  assert.equal(g.flatMap((x) => x.rows).length, rows.length)
  assert.ok(g.every((x) => x.day))
})

test("chips count sessions per repo, then per block of the active repo", () => {
  const c = chipRows("block", rows, { primary: null, secondary: null }, NAMES)
  assert.deepEqual(c.primary, [{ key: "hogwarts", count: 4 }, { key: "mkan", count: 1 }])
  assert.deepEqual(c.secondary, [])
  const h = chipRows("block", rows, { primary: "hogwarts", secondary: null }, NAMES)
  assert.deepEqual(h.secondary, [{ key: "admission", count: 2 }, { key: "finance", count: 1 }])
  assert.deepEqual(chipRows("day", rows, { primary: null, secondary: null }), { primary: [], secondary: [] })
  const d = chipRows("department", rows, { primary: "tech", secondary: null }, NAMES)
  assert.deepEqual(d.primary[0], { key: "tech", count: 4 })
  assert.deepEqual(d.secondary, [{ key: "backend", count: 2 }])
})

test("the active chips narrow the list", () => {
  assert.equal(applyFilter("block", rows, { primary: null, secondary: null }, NAMES).length, 6)
  assert.deepEqual(applyFilter("block", rows, { primary: "hogwarts", secondary: "finance" }, NAMES).map((s) => s.id), ["b"])
  assert.deepEqual(applyFilter("department", rows, { primary: "tech", secondary: "backend" }, NAMES).map((s) => s.id), ["a", "d"])
  assert.equal(applyFilter("day", rows, { primary: "x", secondary: null }).length, 6)
})

test("blockOf: an empty block means the whole repo, so the title is not read", () => {
  const names = { hogwarts: ["admission"] }
  assert.equal(blockOf({ block: "", repo: "hogwarts", title: "fix admission form" }, names), null)
  assert.equal(blockOf({ repo: "hogwarts", title: "fix admission form" }, names), "admission")
})
