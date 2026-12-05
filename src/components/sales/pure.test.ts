// node --test src/components/sales/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { NOTE_MAX, asOfText, barWidth, cleanNote, convLine, groupByStage, hasMetrics, idsOf, interval, isApproved, money, nameMap, nameOf, pct, rateLine, sentTarget, sortRows, sourceOf, topBottleneck, viewOf, viewOfSource } from "./pure.ts"
import type { Bottleneck, Company, SalesState, TodayRow } from "./types.ts"

const row = (companyId: string, kind: string, priority: number): TodayRow => ({ kind, companyId, stage: "WARM", whyEn: "", whyAr: "", priority })
const co = (id: string, name: string, stage: string): Company => ({ id, name, stage })
const bn = (stage: string, score: number): Bottleneck => ({ stage, conv: null, prior: null, score, leverEn: "", leverAr: "", action: "" })

test("a view is a known name, and a gear source sales-<view> draws it", () => {
  assert.equal(viewOf("wave"), "wave")
  assert.equal(viewOf("bogus"), null)
  assert.equal(viewOf(null), null)
  assert.equal(sourceOf("funnel"), "sales-funnel")
  assert.equal(viewOfSource("sales-wave"), "wave")
  assert.equal(viewOfSource("sales-bogus"), null)
  assert.equal(viewOfSource("crm"), null)
  assert.equal(viewOfSource(null), null)
})

test("rows sort by priority, then kind, then id; the input is untouched", () => {
  const rows = [row("c", "warm", 10), row("b", "stall", 50), row("a", "reply", 50), row("d", "reply", 90)]
  assert.deepEqual(sortRows(rows).map((r) => r.companyId), ["d", "a", "b", "c"])
  assert.equal(rows[0].companyId, "c")
  assert.deepEqual(sortRows([row("z", "reply", 1), row("y", "reply", 1)]).map((r) => r.companyId), ["y", "z"])
})

test("percentages and intervals", () => {
  assert.equal(pct(0.256), "26%")
  assert.equal(pct(0.045), "4.5%")
  assert.equal(pct(0), "0%")
  assert.equal(pct(1), "100%")
  assert.equal(pct(null), "—")
  assert.equal(pct(Number.NaN), "—")
  assert.equal(interval(0.1, 0.5), "10–50%")
  assert.equal(interval(null, 0.5), "—")
  assert.equal(convLine({ rate: 0.25, lo: 0.1, hi: 0.5, n: 8 }, "no sample"), "25% [10–50%] n=8")
  assert.equal(convLine(null, "no sample"), "no sample")
  assert.equal(rateLine(0.2, 0.1, 0.35), "20% [10–35%]")
  assert.equal(rateLine(null, null, null), "—")
})

test("bars: proportional, a small count stays visible, zero stays empty", () => {
  assert.equal(barWidth(50, 100), 50)
  assert.equal(barWidth(1, 3000), 2)
  assert.equal(barWidth(0, 100), 0)
  assert.equal(barWidth(5, 0), 0)
})

test("the top bottleneck is the highest score, the first on a tie", () => {
  assert.equal(topBottleneck([bn("A", 1), bn("B", 3), bn("C", 3)])?.stage, "B")
  assert.equal(topBottleneck([]), null)
})

test("money and dates", () => {
  assert.equal(money(12000), "12,000")
  assert.equal(money(4200.5), "4,201")
  assert.equal(asOfText("2026-12-02T07:00:00Z"), "2026-12-02 07:00")
  assert.equal(asOfText(null), "—")
  assert.equal(asOfText("yesterday"), "yesterday")
})

test("the pipeline groups by the ladder, unknown stages last, names sorted", () => {
  const groups = groupByStage([co("1", "Beta", "PILOT"), co("2", "Alpha", "PILOT"), co("3", "X", "ZETA"), co("4", "Y", "WARM"), co("5", "W", "ALPHA")])
  assert.deepEqual(groups.map((g) => g.stage), ["WARM", "PILOT", "ALPHA", "ZETA"])
  assert.deepEqual(groups[1].companies.map((c) => c.name), ["Alpha", "Beta"])
})

test("names: resolved from the CRM, the id's start while it has not answered", () => {
  const names = nameMap([co("00000000-aaaa", "Fake School", "WARM")])
  assert.equal(nameOf(names, "00000000-aaaa"), "Fake School")
  assert.equal(nameOf(names, "11111111-bbbb"), "11111111")
})

test("state helpers: ids, metrics presence, approval", () => {
  const state = {
    today: { asOf: null, rows: [row("a", "reply", 1), row("b", "warm", 1)] },
    wave: { wave: "w", createdAt: null, lane: "", size: 0, rows: [{ companyId: "b", lane: "", segment: "", variantId: "" }, { companyId: "c", lane: "", segment: "", variantId: "" }], approved: null, previews: [] },
    metrics: { asOf: null, stages: [], velocity: [], variants: [], cash: null, bottlenecks: [] },
  } satisfies SalesState
  assert.deepEqual(idsOf(state).sort(), ["a", "b", "c"])
  assert.equal(hasMetrics(state), false)
  assert.equal(isApproved(state.wave), false)
  assert.equal(isApproved({ ...state.wave, approved: { by: "x", at: "y" } }), true)
  assert.equal(isApproved(null), false)
})

test("a draft sorts after a stall and before warm", () => {
  const rows = [row("w", "warm", 5), row("d", "draft", 5), row("s", "stall", 5), row("r", "reply", 5)]
  assert.deepEqual(sortRows(rows).map((r) => r.kind), ["reply", "stall", "draft", "warm"])
})

test("a note is trimmed, cut by characters, and blank is none", () => {
  assert.equal(cleanNote("  called  "), "called")
  assert.equal(cleanNote("   "), undefined)
  assert.equal(cleanNote(""), undefined)
  assert.equal(cleanNote("x".repeat(NOTE_MAX + 20))?.length, NOTE_MAX)
  assert.equal([...(cleanNote("س".repeat(NOTE_MAX + 5)) ?? "")].length, NOTE_MAX)
})

test("mark sent exists only after a wave text was opened", () => {
  assert.deepEqual(sentTarget({ withText: true, wave: "w2", touch: 1 }), { wave: "w2", touch: 1 })
  assert.deepEqual(sentTarget({ withText: true, wave: "w2", touch: null }), { wave: "w2", touch: null })
  assert.equal(sentTarget({ withText: false, wave: null, touch: null }), null)
  assert.equal(sentTarget({ withText: true, wave: null, touch: 1 }), null)
})

// --- funding ---

import { DEADLINE_WARN_DAYS, deadlineInfo, fundingSections, isUrgent, openLink, scorecard, sortPrograms } from "./pure.ts"
import type { FundingProgram } from "./types.ts"

const fp = (id: string, o: Partial<FundingProgram> = {}): FundingProgram => ({
  id, name: id, type: "GRANT", status: "ELIGIBLE", rung: null, deadline: null, country: null, amountUsd: null, equity: null, applyUrl: null, programUrl: null, beneficiary: null, inWave: false, variant: null, ...o,
})

test("funding is a Sales view with its own gear source", () => {
  assert.equal(viewOf("funding"), "funding")
  assert.equal(viewOfSource("sales-funding"), "funding")
})

test("programs sort wave first, then deadline ascending with no deadline last", () => {
  const rows = [fp("c"), fp("b", { deadline: "2026-12-20T00:00:00Z" }), fp("a", { deadline: "2026-12-30T00:00:00Z", inWave: true }), fp("d", { deadline: "2026-12-01T00:00:00Z", inWave: true })]
  assert.deepEqual(sortPrograms(rows).map((p) => p.id), ["d", "a", "b", "c"])
  assert.deepEqual(rows.map((p) => p.id), ["c", "b", "a", "d"], "the input is untouched")
})

test("a deadline within 14 days (or already past) is urgent; none is rolling", () => {
  const now = new Date("2026-12-05T10:00:00Z")
  assert.deepEqual(deadlineInfo(null, now), { kind: "rolling", days: null })
  assert.deepEqual(deadlineInfo("garbage", now), { kind: "rolling", days: null })
  assert.equal(deadlineInfo("2026-12-05T23:00:00Z", now).days, 0)
  assert.equal(deadlineInfo("2026-12-19T12:00:00Z", now).kind, "soon")
  assert.equal(deadlineInfo("2026-12-19T12:00:00Z", now).days, DEADLINE_WARN_DAYS)
  assert.equal(deadlineInfo("2026-12-20T12:00:00Z", now).kind, "later")
  assert.equal(deadlineInfo("2026-12-04T12:00:00Z", now).kind, "past")
  assert.equal(isUrgent(deadlineInfo("2026-12-10T00:00:00Z", now)), true)
  assert.equal(isUrgent(deadlineInfo("2027-03-01T00:00:00Z", now)), false)
  assert.equal(isUrgent(deadlineInfo(null, now)), false)
})

test("sections: the wave, then eligible and in-progress, then to review; not-eligible is left out", () => {
  const s = fundingSections([
    fp("w", { inWave: true, status: "SUBMITTED" }),
    fp("e", { status: "ELIGIBLE" }),
    fp("p", { status: "PREPARING" }),
    fp("r", { status: "TO_REVIEW" }),
    fp("n", { status: "NOT_ELIGIBLE" }),
  ])
  assert.deepEqual(s.wave.map((p) => p.id), ["w"])
  assert.deepEqual(s.eligible.map((p) => p.id), ["e", "p"])
  assert.deepEqual(s.review.map((p) => p.id), ["r"])
})

test("the scorecard counts the wave's four statuses (or all programs)", () => {
  const rows = [fp("a", { inWave: true, status: "SUBMITTED" }), fp("b", { status: "SUBMITTED" }), fp("c", { inWave: true, status: "INTERVIEW" }), fp("d", { inWave: true, status: "CLAIMED" }), fp("e", { inWave: true, status: "REJECTED" })]
  assert.deepEqual(scorecard(rows), { submitted: 1, interview: 1, accepted: 0, claimed: 1 })
  assert.equal(scorecard(rows, false).submitted, 2)
})

test("the apply link opens first, then the program page", () => {
  assert.equal(openLink({ applyUrl: "https://a", programUrl: "https://p" }), "https://a")
  assert.equal(openLink({ applyUrl: null, programUrl: "https://p" }), "https://p")
  assert.equal(openLink({ applyUrl: null, programUrl: null }), null)
})
