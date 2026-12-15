import assert from "node:assert/strict"
import { test } from "node:test"

import { dedupe, fresh, moveFocus, rank, reportRef, rowOfDraft, targetOf, waited, withoutReportIssues, type Row } from "./pure.ts"

const row = (id: string, kind: Row["kind"], at: number, extra: Partial<Row> = {}): Row => ({ id, kind, title: id, source: "x", at, ...extra })

test("rank: blocking first, newest first inside a rank", () => {
  const out = rank([row("r1", "issue-review", 50), row("h1", "issue-human", 10), row("q1", "chat-question", 5), row("q2", "chat-question", 9), row("d1", "draft", 99)])
  assert.deepEqual(out.map((r) => r.id), ["q2", "q1", "h1", "d1", "r1"])
})

test("rank: equal times fall back to the id and the input is not changed", () => {
  const input = [row("b", "draft", 1), row("a", "draft", 1)]
  assert.deepEqual(rank(input).map((r) => r.id), ["a", "b"])
  assert.equal(input[0].id, "b")
})

test("dedupe keeps the first of an id", () => {
  assert.equal(dedupe([row("a", "draft", 1), row("a", "issue-human", 2)]).length, 1)
})

test("moveFocus: J/K clamp, digits jump, other keys are not ours", () => {
  assert.equal(moveFocus("j", 0, 3), 1)
  assert.equal(moveFocus("j", 2, 3), 2)
  assert.equal(moveFocus("k", 0, 3), 0)
  assert.equal(moveFocus("k", 2, 3), 1)
  assert.equal(moveFocus("3", 0, 3), 2)
  assert.equal(moveFocus("4", 0, 3), null)
  assert.equal(moveFocus("0", 0, 3), null)
  assert.equal(moveFocus("x", 0, 3), null)
  assert.equal(moveFocus("j", 0, 0), null)
})

test("targetOf: chat to its session, issue to its page, another address to the browser, limit and draft home", () => {
  assert.deepEqual(targetOf(row("c", "chat-question", 1, { session: "s 1" }), "ar"), { kind: "route", path: "/ar/?s=s%201" })
  assert.deepEqual(targetOf(row("i", "issue-human", 1, { url: "https://github.com/databayt/kun/issues/1" }), "en"), { kind: "issue", at: { repo: "kun", number: 1 } })
  assert.deepEqual(targetOf(row("m", "main-red", 1, { url: "https://github.com/databayt/kun/actions/runs/1" }), "en"), { kind: "external", url: "https://github.com/databayt/kun/actions/runs/1" })
  assert.deepEqual(targetOf(row("l", "chat-limit", 1), "en"), { kind: "route", path: "/en/" })
  assert.equal(targetOf(row("i", "issue-review", 1), "en"), null)
})

test("rowOfDraft: Arabic first, empty drafts dropped, long text clipped", () => {
  const d = { id: "1", brand: "mkan", ar: " مرحبا ", en: "hi", answeredAt: "2026-12-11T10:00:00Z", createdAt: "2026-12-10T10:00:00Z" }
  assert.equal(rowOfDraft(d)?.title, "مرحبا")
  assert.equal(rowOfDraft(d)?.at, 1796983200)
  assert.equal(rowOfDraft({ ...d, ar: "", en: " " }), null)
  assert.ok((rowOfDraft({ ...d, ar: "x".repeat(300) })?.title.length ?? 0) <= 120)
})

test("waited: shortest unit, empty when unknown", () => {
  const now = 10_000_000 * 1000
  assert.equal(waited(10_000_000 - 90, now, false), "1m")
  assert.equal(waited(10_000_000 - 7200, now, false), "2h")
  assert.equal(waited(10_000_000 - 3 * 86400, now, true), "3ي")
  assert.equal(waited(0, now, false), "")
})

test("rank: a held report blocks like a person-gate issue", () => {
  const out = rank([row("d", "draft", 99), row("r", "report-hold", 5), row("h", "issue-human", 9), row("q", "chat-question", 1)])
  assert.deepEqual(out.map((r) => r.id), ["q", "h", "r", "d"])
})

test("reportRef reads repo and number from a report row only", () => {
  assert.deepEqual(reportRef(row("report:hogwarts#7", "report-hold", 1, { source: "hogwarts#7" })), { repo: "hogwarts", number: 7 })
  assert.equal(reportRef(row("x", "issue-human", 1, { source: "hogwarts#7" })), null)
  assert.equal(reportRef(row("x", "report-hold", 1, { source: "../x#7" })), null)
  assert.equal(reportRef(row("x", "report-hold", 1, { source: "nope" })), null)
})

test("withoutReportIssues: a held report hides its own issue row, nothing else", () => {
  const rows = [row("issue:hogwarts#7", "issue-human", 1, { source: "hogwarts#7" }), row("report:hogwarts#7", "report-hold", 1, { source: "hogwarts#7" }), row("issue:hogwarts#8", "issue-human", 1, { source: "hogwarts#8" })]
  assert.deepEqual(withoutReportIssues(rows).map((r) => r.id), ["report:hogwarts#7", "issue:hogwarts#8"])
})

test("fresh: a chat older than 7 days drops, newer and unknown stay, issues and reports are untouched", () => {
  const nowMs = 100 * 86400 * 1000
  const nowS = nowMs / 1000
  const old = nowS - 8 * 86400
  const rows = [
    row("c-old", "chat-question", old),
    row("l-old", "chat-limit", old),
    row("c-new", "chat-question", nowS - 6 * 86400),
    row("c-unknown", "chat-question", 0),
    row("i-old", "issue-human", old),
    row("r-old", "issue-review", old),
    row("rep-old", "report-hold", old),
  ]
  assert.deepEqual(fresh(rows, nowMs).map((r) => r.id), ["c-new", "c-unknown", "i-old", "r-old", "rep-old"])
})

test("rowOfDraft: a draft planned for a past day drops; waiting, today and later stay", () => {
  const nowMs = Date.parse("2026-12-12T15:00:00")
  const d = { id: "1", brand: "mkan", ar: "مرحبا", en: "hi", answeredAt: "2026-12-11T10:00:00", createdAt: "2026-12-10T10:00:00" }
  assert.ok(rowOfDraft(d, nowMs), "no plan: waiting for review")
  assert.ok(rowOfDraft({ ...d, plannedFor: null }, nowMs))
  assert.equal(rowOfDraft({ ...d, plannedFor: "2026-12-11T20:00:00" }, nowMs), null, "yesterday")
  assert.ok(rowOfDraft({ ...d, plannedFor: "2026-12-12T08:00:00" }, nowMs), "earlier today still counts")
  assert.ok(rowOfDraft({ ...d, plannedFor: "2026-12-14T08:00:00" }, nowMs), "later")
  assert.ok(rowOfDraft({ ...d, plannedFor: "not a date" }, nowMs), "an unreadable plan does not hide a draft")
})
