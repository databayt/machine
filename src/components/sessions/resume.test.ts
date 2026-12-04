import assert from "node:assert/strict"
import { test } from "node:test"

import { filterSessions, isFailure, relativeTime, runQueue } from "./resume-pure.ts"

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
