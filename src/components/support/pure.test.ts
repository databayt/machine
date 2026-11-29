// node --test src/components/support/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { ago, atRiskCases, bySla, canRetire, counts, jobTone, openCases, percent, slaClock, slaOf, span, stageRow, viewOf, waitingCases } from "./pure.ts"
import type { Case, JobRun, SupportState } from "./types.ts"

const NOW = Date.parse("2026-11-29T18:00:00Z")
const at = (h: number) => new Date(NOW + h * 3_600_000).toISOString()
const c = (id: string, over: Partial<Case> = {}): Case => ({
  id, school: "alabidae", issue: null, url: null, title: id, topic: "login", stage: "triage", lane: "script", tier: 1,
  openedAt: null, slaDueAt: at(5), waitingOn: "agent", draftPath: null, updatedAt: null, sendRequested: false, ...over,
})

test("open and waiting: done cases leave both, waiting means a human", () => {
  const cases = [c("a"), c("b", { waitingOn: "human" }), c("d", { stage: "done", waitingOn: "human" })]
  assert.deepEqual(openCases(cases).map((x) => x.id), ["a", "b"])
  assert.deepEqual(waitingCases(cases).map((x) => x.id), ["b"])
})

test("the tightest deadline comes first, no deadline last, ties by id", () => {
  const list = [c("z", { slaDueAt: null }), c("m", { slaDueAt: at(3) }), c("k", { slaDueAt: at(3) }), c("p", { slaDueAt: at(-1) })]
  assert.deepEqual([...list].sort(bySla).map((x) => x.id), ["p", "k", "m", "z"])
})

test("SLA: overdue and at risk, with a two-hour window", () => {
  assert.deepEqual(slaOf(c("a", { slaDueAt: at(5) }), NOW), { minutes: 300, overdue: false, atRisk: false })
  assert.deepEqual(slaOf(c("a", { slaDueAt: at(2) }), NOW), { minutes: 120, overdue: false, atRisk: true })
  assert.deepEqual(slaOf(c("a", { slaDueAt: at(-3) }), NOW), { minutes: -180, overdue: true, atRisk: true })
  assert.deepEqual(slaOf(c("a", { slaDueAt: null }), NOW), { minutes: null, overdue: false, atRisk: false })
  assert.equal(slaOf(c("a", { slaDueAt: "garbage" }), NOW).minutes, null)
  assert.deepEqual(atRiskCases([c("a"), c("b", { slaDueAt: at(1) }), c("d", { slaDueAt: at(-1), stage: "done" })], NOW).map((x) => x.id), ["b"])
})

test("spans in English", () => {
  assert.equal(span(5, false), "5 min")
  assert.equal(span(-90, false), "2 h")
  assert.equal(span(60 * 47, false), "47 h")
  assert.equal(span(60 * 72, false), "3 d")
})

test("spans in Arabic use the dual and the plural", () => {
  assert.equal(span(1, true), "دقيقة")
  assert.equal(span(2, true), "دقيقتان")
  assert.equal(span(5, true), "5 دقائق")
  assert.equal(span(120, true), "ساعتان")
  assert.equal(span(60 * 11, true), "11 ساعة")
  assert.equal(span(60 * 24 * 3, true), "3 أيام")
})

test("the SLA clock reads in both languages", () => {
  const due = slaOf(c("a", { slaDueAt: at(3) }), NOW)
  assert.equal(slaClock(due, false), "due in 3 h")
  assert.equal(slaClock(due, true), "متبقٍ 3 ساعات")
  const late = slaOf(c("a", { slaDueAt: at(-2) }), NOW)
  assert.equal(slaClock(late, false), "overdue by 2 h")
  assert.equal(slaClock(late, true), "متأخر ساعتان")
  assert.equal(slaClock(slaOf(c("a", { slaDueAt: null }), NOW), false), "no deadline")
})

test("ago", () => {
  assert.equal(ago(at(-0.1), NOW, false), "6 min ago")
  assert.equal(ago(at(-0.1), NOW, true), "منذ 6 دقائق")
  assert.equal(ago(new Date(NOW).toISOString(), NOW, false), "just now")
  assert.equal(ago(null, NOW, false), "—")
  assert.equal(ago("nope", NOW, true), "—")
})

test("a view in the address is one of the five or nothing", () => {
  assert.equal(viewOf("waiting"), "waiting")
  assert.equal(viewOf("../x"), null)
  assert.equal(viewOf(null), null)
})

test("the bench: a stage with no row still shows, ", () => {
  const bench = { updated: null, stages: [{ stage: "draft", holder: "claude", pinned: null, livePass: 0.9, lanes: [{ lane: "haiku", score: 71, n: 3 }, { lane: "claude", score: 94, n: 9 }] }] }
  assert.equal(stageRow(bench, "draft").holder, "claude")
  assert.deepEqual(stageRow(bench, "fix"), { stage: "fix", holder: "", pinned: null, livePass: null, lanes: [] })
  assert.equal(percent(0.923), "92%")
  assert.equal(percent(null), "—")
})

test("job tone: a person-needed job is red, none is never run", () => {
  const run = (over: Partial<JobRun>): JobRun => ({ job: "sla", status: "ok", ts: null, started: null, summary: "", needsHuman: false, ...over })
  assert.equal(jobTone(run({})), "ok")
  assert.equal(jobTone(run({ status: "none" })), "none")
  assert.equal(jobTone(run({ status: "fail" })), "fail")
  assert.equal(jobTone(run({ needsHuman: true })), "fail")
  assert.equal(jobTone(run({ status: "running" })), "run")
})

test("retire is offered until an entry is retired; the home counts", () => {
  assert.equal(canRetire({ id: "k", symptom: "", guideSlug: "", status: "live", createdAt: null }), true)
  assert.equal(canRetire({ id: "k", symptom: "", guideSlug: "", status: "retired", createdAt: null }), false)
  const state = {
    cases: { updated: null, cases: [c("a"), c("b", { waitingOn: "human", slaDueAt: at(1) }), c("d", { stage: "done" })] },
    bench: { updated: null, stages: [] }, kb: { date: null, entries: [{ id: "k", symptom: "", guideSlug: "", status: "live", createdAt: null }] }, runs: [],
  } satisfies SupportState
  assert.deepEqual(counts(state, NOW), { open: 2, waiting: 1, atRisk: 1, kb: 1 })
})
