// node --test src/components/sales/view.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { DEADLINE_WARN_DAYS, deadlineInfo, fundingSections, isUrgent, openLink, sortPrograms } from "./funding.ts"
import { asOfText, hasMetrics, idsOf, money, nameMap, nameOf, schoolName, sentTarget, shortlist } from "./show.ts"
import type { FundingProgram, SalesState, Company, TodayRow } from "./types.ts"
import { sourceOf, viewOf, viewOfSource } from "./view.ts"

const row = (companyId: string, kind: string, priority: number): TodayRow => ({ kind, companyId, stage: "WARM", whyEn: "", whyAr: "", priority })
const co = (id: string, name: string, stage: string): Company => ({ id, name, stage, ownerId: "", owner: "" })
const fp = (id: string, o: Partial<FundingProgram> = {}): FundingProgram => ({
  id, name: id, type: "GRANT", status: "ELIGIBLE", rung: null, deadline: null, country: null, amountUsd: null, equity: null, applyUrl: null, programUrl: null, beneficiary: null, inWave: false, variant: null, ...o,
})

test("a view is a known name, and a gear source sales-<view> draws it", () => {
  assert.equal(viewOf("wave"), "wave")
  assert.equal(viewOf("bogus"), null)
  assert.equal(viewOf(null), null)
  assert.equal(sourceOf("funnel"), "sales-funnel")
  assert.equal(viewOfSource("sales-wave"), "wave")
  assert.equal(viewOfSource("sales-bogus"), null)
  assert.equal(viewOfSource("crm"), null)
  assert.equal(viewOfSource(null), null)
  for (const v of ["out", "new", "words"]) assert.equal(viewOfSource(`sales-${v}`), v)
})

test("money and dates", () => {
  assert.equal(money(12000), "12,000")
  assert.equal(money(4200.5), "4,201")
  assert.equal(asOfText("2026-12-02T07:00:00Z"), "2026-12-02 07:00")
  assert.equal(asOfText(null), "—")
  assert.equal(asOfText("yesterday"), "yesterday")
})

test("names: resolved from the CRM, the id's start while it has not answered", () => {
  const names = nameMap([co("00000000-aaaa", "Fake School", "WARM")])
  assert.equal(nameOf(names, "00000000-aaaa"), "Fake School")
  assert.equal(nameOf(names, "11111111-bbbb"), "11111111")
})

test("state helpers: ids and metrics presence", () => {
  const state = {
    today: { asOf: null, rows: [row("a", "reply", 1), row("b", "warm", 1)], due: [], byStep: {} },
    waves: [{ wave: "w", createdAt: null, lane: "", size: 0, rows: [{ companyId: "b", lane: "", segment: "", variantId: "", sent: false, market: "" }, { companyId: "c", lane: "", segment: "", variantId: "", sent: false, market: "" }], approved: null, previews: [], number: "w", sent: 0, open: true }],
    metrics: { asOf: null, stages: [], velocity: [], variants: [], cash: null, bottlenecks: [], line: null },
    out: null,
  } satisfies SalesState
  assert.deepEqual(idsOf(state).sort(), ["a", "b", "c"])
  assert.equal(hasMetrics(state), false)
})

test("mark sent exists only after a wave text was opened", () => {
  assert.deepEqual(sentTarget({ withText: true, wave: "w2", touch: 1 }), { wave: "w2", touch: 1 })
  assert.deepEqual(sentTarget({ withText: true, wave: "w2", touch: null }), { wave: "w2", touch: null })
  assert.equal(sentTarget({ withText: false, wave: null, touch: null }), null)
  assert.equal(sentTarget({ withText: true, wave: null, touch: 1 }), null)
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

test("the apply link opens first, then the program page", () => {
  assert.equal(openLink({ applyUrl: "https://a", programUrl: "https://p" }), "https://a")
  assert.equal(openLink({ applyUrl: null, programUrl: "https://p" }), "https://p")
  assert.equal(openLink({ applyUrl: null, programUrl: null }), null)
})

test("due is a view and a gear source", () => {
  assert.equal(viewOf("due"), "due")
  assert.equal(viewOfSource("sales-due"), "due")
})

test("the line and the chats are views, drawn from sales-line and sales-chats", () => {
  assert.equal(viewOf("line"), "line")
  assert.equal(viewOf("chats"), "chats")
  assert.equal(viewOfSource("sales-line"), "line")
  assert.equal(viewOfSource("sales-chats"), "chats")
  assert.equal(sourceOf("chats"), "sales-chats")
})

test("the shortlist folds to three, shows four or fewer whole, and puts the unsent first once approved", () => {
  const r = (id: string, sent = false) => ({ id, sent })
  const ids = (x: { id: string }[]) => x.map((y) => y.id).join("")
  const ten = "abcdefghij".split("").map((id) => r(id))
  assert.deepEqual([ids(shortlist(ten, false, false).shown), shortlist(ten, false, false).hidden], ["abc", 7])
  assert.deepEqual([ids(shortlist(ten, false, true).shown), shortlist(ten, false, true).hidden], ["abcdefghij", 0])
  assert.equal(shortlist(ten.slice(0, 4), false, false).hidden, 0)
  assert.equal(shortlist(ten.slice(0, 5), false, false).hidden, 2)
  const some = [r("a", true), r("b"), r("c", true), r("d"), r("e"), r("f", true)]
  assert.equal(ids(shortlist(some, true, false).shown), "bde", "the next ones to send lead")
  assert.equal(ids(shortlist(some, true, true).shown), "bdeacf")
  assert.equal(ids(shortlist(some, false, true).shown), "abcdef", "before approval the order is the file's")
  assert.deepEqual(shortlist([], true, false), { shown: [], hidden: 0 })
})

test("a website-chat lead never shows the contact it was stored under", () => {
  assert.equal(schoolName("Chatbot · someone@example.com", "Website chat"), "Website chat")
  assert.equal(schoolName("Fake School", "Website chat"), "Fake School")
})


test("doors is a view, drawn from sales-doors", () => {
  assert.equal(viewOf("doors"), "doors")
  assert.equal(viewOfSource("sales-doors"), "doors")
  assert.equal(sourceOf("doors"), "sales-doors")
})
