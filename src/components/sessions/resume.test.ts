import assert from "node:assert/strict"
import { test } from "node:test"

import {
  allFacets, applyFilters, blockOf, facets, filterSessions, groupBy, isFailure, NO_FILTER, NO_REPO, relativeTime, runQueue, sanitizeFilter, WHOLE_REPO,
} from "./resume-pure.ts"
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

const F = (o: Partial<typeof NO_FILTER>) => ({ ...NO_FILTER, ...o })
const keys = (o: { key: string }[]) => o.map((x) => x.key)

test("facets count every dimension over the sessions the other dimensions keep", () => {
  const all = facets(rows, NO_FILTER, NAMES)
  assert.deepEqual(all.department[0], { key: "tech", count: 4 })
  assert.deepEqual(all.repo, [{ key: "hogwarts", count: 4 }, { key: NO_REPO, count: 1 }, { key: "mkan", count: 1 }].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key)))
  // picking a repo changes the department counts, but not the repo's own counts
  const h = facets(rows, F({ repo: "hogwarts" }), NAMES)
  assert.deepEqual(h.department, [{ key: "tech", count: 3 }, { key: "sales", count: 1 }])
  assert.equal(h.repo.find((o) => o.key === "mkan")?.count, 1)
  // and a department changes the repo counts
  const t = facets(rows, F({ department: "sales" }), NAMES)
  assert.deepEqual(t.repo, [{ key: "hogwarts", count: 1 }])
})

test("a sub needs a department, a block needs a repo", () => {
  assert.deepEqual(facets(rows, NO_FILTER, NAMES).sub, [])
  assert.deepEqual(facets(rows, NO_FILTER, NAMES).block, [])
  assert.deepEqual(facets(rows, F({ department: "tech" }), NAMES).sub, [{ key: "backend", count: 2 }])
  assert.deepEqual(facets(rows, F({ repo: NO_REPO }), NAMES).block, [])
  const b = facets(rows, F({ repo: "hogwarts" }), NAMES).block
  assert.deepEqual(keys(b).sort(), ["admission", "finance", WHOLE_REPO].sort())
  assert.equal(b.find((o) => o.key === "admission")?.count, 2)
  // a sub or block with no department/repo is ignored
  assert.equal(applyFilters(rows, F({ sub: "backend" }), NAMES).length, 6)
  assert.equal(applyFilters(rows, F({ block: "finance" }), NAMES).length, 6)
})

test("NO_REPO and WHOLE_REPO select the sessions without a repo or a block", () => {
  assert.deepEqual(applyFilters(rows, F({ repo: NO_REPO }), NAMES).map((s) => s.id), ["e"])
  assert.deepEqual(applyFilters(rows, F({ repo: "hogwarts", block: WHOLE_REPO }), NAMES).map((s) => s.id), ["c"])
})

test("applyFilters keeps what all four selects keep", () => {
  assert.equal(applyFilters(rows, NO_FILTER, NAMES).length, 6)
  assert.deepEqual(applyFilters(rows, F({ repo: "hogwarts", block: "finance" }), NAMES).map((s) => s.id), ["b"])
  assert.deepEqual(applyFilters(rows, F({ department: "tech", sub: "backend" }), NAMES).map((s) => s.id), ["a", "d"])
  assert.deepEqual(
    applyFilters(rows, F({ department: "tech", sub: "backend", repo: "hogwarts", block: "admission" }), NAMES).map((s) => s.id),
    ["a"],
  )
})

test("sanitizeFilter drops values no session offers", () => {
  const f = F({ department: "ghost", sub: "backend", repo: "hogwarts", block: "nope" })
  const out = sanitizeFilter(f, allFacets(rows, f, NAMES))
  assert.deepEqual(out, F({ repo: "hogwarts" }))
  const ok = F({ department: "tech", sub: "backend", repo: "hogwarts", block: "admission" })
  assert.deepEqual(sanitizeFilter(ok, allFacets(rows, ok, NAMES)), ok)
  const none = F({ repo: NO_REPO, block: WHOLE_REPO })
  assert.deepEqual(sanitizeFilter(none, allFacets(rows, none, NAMES)), F({ repo: NO_REPO }))
})

test("search also matches block, sub and task", () => {
  const r = [
    { title: "a", block: "admission", sub: null, task: null },
    { title: "b", block: null, sub: "backend", task: null },
    { title: "c", block: null, sub: null, task: "#42" },
  ]
  assert.deepEqual(filterSessions(r, "admiss"), [r[0]])
  assert.deepEqual(filterSessions(r, "BACK"), [r[1]])
  assert.deepEqual(filterSessions(r, "#42"), [r[2]])
})

test("blockOf: an empty block means the whole repo, so the title is not read", () => {
  const names = { hogwarts: ["admission"] }
  assert.equal(blockOf({ block: "", repo: "hogwarts", title: "fix admission form" }, names), null)
  assert.equal(blockOf({ repo: "hogwarts", title: "fix admission form" }, names), "admission")
})
