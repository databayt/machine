// node --test src/components/sales/jobs.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { SYNC_KEY, agoText, asksFirst, canRun, clockText, hasLog, jobLine, jobRows, logMeta, loopVerb, pendingFor } from "./jobs.ts"
import type { JobRequest } from "./types.ts"

const req = (key: string, verb = "run"): JobRequest => ({ id: key, key, verb, by: "ali", at: "t" })
const facts = (key: string, over: Partial<{ paused: boolean; actions: string[] }> = {}) => ({ key, state: "ok", paused: false, lastOk: null, next: null, actions: ["run", "pause", "resume"], ...over })

test("job rows follow the settings, skip Sync, join facts and find pending requests", () => {
  const specs = [{ key: SYNC_KEY, label: { en: "Sync", ar: "م" }, confirm: null }, { key: "a", label: { en: "A", ar: "أ" }, confirm: null }, { key: "b", label: { en: "B", ar: "ب" }, confirm: null }]
  const rows = jobRows(specs, [facts("a")], [req("a")])
  assert.deepEqual(rows.map((r) => r.spec.key), ["a", "b"])
  assert.equal(rows[0].pending?.id, "a")
  assert.equal(rows[1].facts.state, "unknown")
  assert.deepEqual(rows[1].facts.actions, [], "a job the list does not know has nothing to press")
  assert.equal(pendingFor([req("x")], "y"), null)
})

test("the loop switch sends pause while it runs and resume while paused, only when the row allows it", () => {
  assert.equal(loopVerb(facts("a")), "pause")
  assert.equal(loopVerb(facts("a", { paused: true })), "resume")
  assert.equal(loopVerb(facts("a", { actions: ["run"] })), null)
  assert.equal(canRun(facts("a"), null), true)
  assert.equal(canRun(facts("a"), req("a")), false)
  assert.equal(canRun(facts("a", { actions: ["pause"] }), null), false)
})

test("only running a job that has a confirm text asks first", () => {
  const c = { en: "Files an issue", ar: "x" }
  assert.equal(asksFirst("run", c), true)
  assert.equal(asksFirst("pause", c), false)
  assert.equal(asksFirst("resume", c), false)
  assert.equal(asksFirst("run", null), false)
})

test("a job line reads 'ago · next' and leaves out what it does not know", () => {
  const now = Date.parse("2026-12-08T09:00:00Z")
  assert.equal(clockText("2026-12-08T07:00:00Z", now, false, "UTC"), "07:00")
  assert.match(clockText("2026-12-09T07:00:00Z", now, false, "UTC"), /^Wed 07:00$/)
  assert.equal(clockText("nope", now, false), "")
  assert.match(agoText("2026-12-08T07:00:00Z", now, false), /2 hr\. ago|2 hours ago/)
  assert.equal(agoText(null, now, false), "")
  assert.match(jobLine({ lastOk: "2026-12-08T07:00:00Z", next: "2026-12-08T10:00:00Z" }, now, false, "UTC"), /ago · next 10:00$/)
  assert.equal(jobLine({ lastOk: null, next: "2026-12-08T10:00:00Z" }, now, false, "UTC"), "next 10:00")
  assert.equal(jobLine({ lastOk: null, next: null }, now, true), "")
})


test("a Log button shows for a team row with a tail and for an engine row with a log action", () => {
  const log = { path: "~/x.md", at: "2026-12-08T07:00:00Z", lines: ["a"] }
  assert.equal(hasLog(facts("a", { actions: ["run", "log"] }), "team"), false, "kun carries the tail itself; the action word alone is not enough")
  assert.equal(hasLog({ ...facts("a"), log }, "team"), true)
  assert.equal(hasLog({ ...facts("a"), log: { ...log, lines: [] } }, "team"), false)
  assert.equal(hasLog(facts("a", { actions: ["log"] }), "engine"), true)
  assert.equal(hasLog(facts("a"), "engine"), false)
})

test("the log's meta line reads path and age, and is empty without a tail", () => {
  const now = Date.parse("2026-12-08T09:00:00Z")
  assert.equal(logMeta({ path: "~/x.md", at: "2026-12-08T07:00:00Z" }, now, false), "~/x.md · 2 hr. ago")
  assert.equal(logMeta({ path: "~/x.md", at: "" }, now, false), "~/x.md")
  assert.equal(logMeta(null, now, false), "")
})
