// node --test src/components/gate/pool.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { complete, rank, tailOf, topPrompts } from "./pool-pure.ts"
import type { PoolEntry } from "./types.ts"

const NOW = Date.parse("2026-12-02T12:00:00Z")
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString()
const prompt = (text: string, count: number, last: string, dept = "tech"): PoolEntry => ({ text, kind: "prompt", dept, count, last })
const gram = (text: string, count: number, last: string, dept = "tech"): PoolEntry => ({ text, kind: "gram", dept, count, last })

test("rank: more uses, more recent, and the same department all rank higher", () => {
  const base = prompt("fix the login bug", 4, daysAgo(2))
  assert.ok(rank({ ...base, count: 20 }, "tech", NOW) > rank(base, "tech", NOW), "frequency")
  assert.ok(rank({ ...base, last: daysAgo(0) }, "tech", NOW) > rank({ ...base, last: daysAgo(60) }, "tech", NOW), "recency")
  assert.ok(rank(base, "tech", NOW) > rank({ ...base, dept: "sales" }, "tech", NOW), "same department")
  assert.ok(rank({ ...base, dept: "" }, "tech", NOW) > rank({ ...base, dept: "sales" }, "tech", NOW), "no department beats another one's")
  assert.ok(rank(base, "tech", NOW) > rank({ ...base, kind: "gram" }, "tech", NOW), "a whole prompt a little above a phrase")
})

test("rank: frequency is damped, recency halves every 30 days", () => {
  const e = prompt("x y", 1, daysAgo(0))
  assert.ok(Math.abs(rank({ ...e, last: daysAgo(30) }, "tech", NOW) / rank(e, "tech", NOW) - 0.5) < 1e-9)
  assert.ok(rank({ ...e, count: 100 }, "tech", NOW) < 10 * rank(e, "tech", NOW))
  // An intent with no time and a damaged time both rank, neither throws.
  assert.ok(Number.isFinite(rank({ ...e, last: "" }, "tech", NOW)) && Number.isFinite(rank({ ...e, last: "nonsense" }, "tech", NOW)))
})

test("a whole prompt completes the line, case-insensitively, keeping what is typed", () => {
  const e = prompt("Fix the login bug in hogwarts", 3, daysAgo(1))
  assert.equal(tailOf("fix the lo", e), "gin bug in hogwarts")
  assert.equal(tailOf("FIX THE LOGIN BUG IN HOGWARTS", e), null, "nothing left to add")
  assert.equal(tailOf("fix the login bug", e), " in hogwarts")
  assert.equal(tailOf("fix then", e), null)
  assert.equal(tailOf("f", e), null, "one letter is too early")
  assert.equal(tailOf("/fix", e), null, "a slash command is not completed")
  assert.equal(tailOf("  fix the lo", e), "gin bug in hogwarts", "leading spaces are not part of the prompt")
})

test("a phrase finishes the word being typed and carries on for its other words", () => {
  assert.equal(tailOf("fix the log", gram("login bug", 5, daysAgo(1))), "in bug")
  assert.equal(tailOf("fix the log", gram("login", 5, daysAgo(1))), "in")
  assert.equal(tailOf("fix the login", gram("login bug", 5, daysAgo(1))), " bug", "the word is whole: carry on with a space")
})

test("a phrase after a finished word predicts the next words", () => {
  assert.equal(tailOf("fix the ", gram("the login bug", 5, daysAgo(1))), "login bug")
  assert.equal(tailOf("fix the ", gram("the", 5, daysAgo(1))), null, "a one-word phrase has no next word")
  assert.equal(tailOf("fix ", gram("the login bug", 5, daysAgo(1))), null, "the phrase must start where the words end")
  assert.equal(tailOf("fix the login ", gram("the login bug", 5, daysAgo(1))), "bug")
  // Arabic works the same way.
  assert.equal(tailOf("اكتب منشو", gram("منشور عن المدرسة", 4, daysAgo(1))), "ر عن المدرسة")
})

test("complete: best first, the same completion once, the limit respected", () => {
  const entries = [
    prompt("fix the login bug in hogwarts", 2, daysAgo(10)),
    prompt("fix the login bug in hogwarts", 3, daysAgo(1), "sales"),
    prompt("fix the login page", 9, daysAgo(1)),
    gram("login bug", 7, daysAgo(1)),
    prompt("write a quote", 50, daysAgo(0)),
  ]
  const got = complete("fix the log", entries, "tech", NOW, 5)
  assert.deepEqual(got.map((g) => g.completion), ["in page", "in bug", "in bug in hogwarts"])
  assert.equal(complete("fix the log", entries, "tech", NOW, 1).length, 1)
  assert.deepEqual(complete("zzz", entries, "tech", NOW), [])
  assert.equal(new Set(got.map((g) => g.completion)).size, got.length)
})

test("complete: the department's own habit beats a more frequent one of another department", () => {
  const entries = [prompt("quote for a school", 10, daysAgo(1), "sales"), prompt("quote the render", 6, daysAgo(1), "video")]
  assert.equal(complete("quo", entries, "video", NOW)[0]!.completion, "te the render")
  assert.equal(complete("quo", entries, "sales", NOW)[0]!.completion, "te for a school")
})

test("topPrompts: this department's repeated prompts, best first, three at most, no duplicates", () => {
  const entries = [
    prompt("fix the login bug", 5, daysAgo(1)),
    prompt("Fix the login bug", 2, daysAgo(3)),
    prompt("run the build and check", 9, daysAgo(2)),
    prompt("watch the deploy", 3, daysAgo(0)),
    prompt("ship hogwarts", 4, daysAgo(40)),
    prompt("ask once only", 1, daysAgo(0)),
    prompt("quote a school", 20, daysAgo(0), "sales"),
    gram("login bug", 30, daysAgo(0)),
  ]
  const top = topPrompts(entries, "tech", NOW)
  assert.equal(top.length, 3)
  assert.deepEqual(top, ["run the build and check", "fix the login bug", "watch the deploy"])
  assert.ok(!top.includes("quote a school") && !top.includes("ask once only"))
  assert.deepEqual(topPrompts(entries, "marketing", NOW), [])
  assert.equal(topPrompts(entries, "tech", NOW, 10, 1).includes("ask once only"), true)
})
