import assert from "node:assert/strict"
import { test } from "node:test"

import { adBlock, adChipDim, adChipLabel, adChipShown, budgetProblem, canAddAd, canEditBudget, canStepDays, canStepDollars, canSwitch, count, defaultBudget, fit, limitsOf, money, sameBudget, sortAds, startsNow, stepDays, stepDollars } from "./ads-pure.ts"
import { itemOfVariant } from "./queue-pure.ts"
import type { AdRow, QueuedVariant } from "./types.ts"

const row = (id: string, state: AdRow["state"], startAt: string | null = null): AdRow => ({ id, variantId: `v${id}`, brand: "mkan", text: id, mediaUrls: [], state, dollars: 6, days: 3, countries: [], spent: 0, reach: null, plays: null, startAt, endAt: null, error: null, url: null })

test("the default is $2 a day for 3 days: $6 over 3 days", () => {
  assert.deepEqual(defaultBudget(), { dollars: 6, days: 3 })
})

test("the bounds: whole numbers, days 1..30, at least a dollar a day, at most $50", () => {
  assert.equal(budgetProblem(6, 3), null)
  assert.equal(budgetProblem(50, 30), null)
  assert.equal(budgetProblem(1, 1), null)
  assert.equal(budgetProblem(2.5, 1), "whole")
  assert.equal(budgetProblem(6, 0), "days")
  assert.equal(budgetProblem(40, 31), "days")
  assert.equal(budgetProblem(51, 3), "max")
  assert.equal(budgetProblem(2, 3), "daily")
})

test("the steppers stay inside the bounds, and more days lift the dollars they need", () => {
  assert.deepEqual(stepDollars({ dollars: 6, days: 3 }, 1), { dollars: 7, days: 3 })
  assert.deepEqual(stepDollars({ dollars: 3, days: 3 }, -1), { dollars: 3, days: 3 }, "never under a dollar a day")
  assert.deepEqual(stepDollars({ dollars: 50, days: 3 }, 1), { dollars: 50, days: 3 })
  assert.deepEqual(stepDays({ dollars: 3, days: 3 }, 1), { dollars: 4, days: 4 })
  assert.deepEqual(stepDays({ dollars: 6, days: 3 }, -1), { dollars: 6, days: 2 })
  assert.deepEqual(stepDays({ dollars: 30, days: 1 }, -1), { dollars: 30, days: 1 })
  assert.deepEqual(stepDays({ dollars: 40, days: 30 }, 1), { dollars: 40, days: 30 })
  assert.equal(canStepDollars({ dollars: 3, days: 3 }, -1), false)
  assert.equal(canStepDays({ dollars: 50, days: 30 }, 1), false)
  assert.equal(canStepDays({ dollars: 6, days: 3 }, -1), true)
  assert.equal(budgetProblem(stepDays({ dollars: 30, days: 30 }, 1).dollars, 30), null)
})

test("fit brings any budget inside the bounds", () => {
  assert.deepEqual(fit(1, 5), { dollars: 5, days: 5 })
  assert.deepEqual(fit(500, 3), { dollars: 50, days: 3 })
  assert.deepEqual(fit(6, 99), { dollars: 30, days: 30 })
  assert.deepEqual(fit(Number.NaN, Number.NaN), { dollars: 1, days: 1 })
  assert.equal(sameBudget({ dollars: 6, days: 3 }, { dollars: 6, days: 3 }), true)
})

test("money and counts as text", () => {
  assert.equal(money(6), "$6")
  assert.equal(money(1.5), "$1.50")
  assert.equal(money(0.1 + 0.2), "$0.30")
  assert.equal(money(null), "—")
  assert.equal(count(12345), "12,345")
  assert.equal(count(null), "—")
})

test("the queue chip: AD $6, hidden without an ad or once it ended, dimmed when paused", () => {
  const ad = { id: "a", state: "active" as const, dollars: 6, days: 3, spent: 0 }
  assert.equal(adChipLabel(ad), "AD $6")
  assert.equal(adChipShown(ad), true)
  assert.equal(adChipShown({ ...ad, state: "planned" }), true)
  assert.equal(adChipShown({ ...ad, state: "paused" }), true)
  assert.equal(adChipShown({ ...ad, state: "ended" }), false)
  assert.equal(adChipShown(null), false)
  assert.equal(adChipShown(undefined), false)
  assert.equal(adChipDim({ state: "paused" }), true)
  assert.equal(adChipDim({ state: "active" }), false)
})

test("only active and paused ads switch; a planned one waits; an ended one cannot change", () => {
  assert.deepEqual((["planned", "active", "paused", "ended", "failed"] as const).map(canSwitch), [false, true, true, false, false])
  assert.deepEqual((["planned", "active", "paused", "ended", "failed"] as const).map(canEditBudget), [true, true, true, false, false])
})

test("the list: running first, then paused, planned, failed, ended; newest start first", () => {
  const list = sortAds([row("e", "ended"), row("p", "planned"), row("a1", "active", "2026-12-01T00:00:00Z"), row("f", "failed"), row("z", "paused"), row("a2", "active", "2026-12-05T00:00:00Z")])
  assert.deepEqual(list.map((x) => x.id), ["a2", "a1", "z", "p", "f", "e"])
})

test("limits: kun's, with the defaults for what is missing", () => {
  assert.deepEqual(limitsOf({ maxTotalDollars: 20 }), { minDailyDollars: 1, maxTotalDollars: 20, maxDays: 30 })
  assert.deepEqual(limitsOf(null), { minDailyDollars: 1, maxTotalDollars: 50, maxDays: 30 })
})

test("a queue row carries its ad and eligibility; an older kun sends neither", () => {
  const v: QueuedVariant = { id: "v1", kind: "scheduled", brand: "mkan", channel: "facebook", text: "x", mediaUrls: [], when: "2026-12-20T10:00:00Z" }
  assert.deepEqual([itemOfVariant(v).ad, itemOfVariant(v).adEligible], [null, false])
  const withAd = itemOfVariant({ ...v, ad: { id: "a", state: "active", dollars: 6, days: 3, spent: 1 }, adEligible: true })
  assert.deepEqual([withAd.ad?.dollars, withAd.adEligible], [6, true])
})

test("Add ad is offered on an eligible post with no ad, or one that ended or failed", () => {
  const ad = (state: AdRow["state"]) => ({ id: "a", state, dollars: 6, days: 3, spent: 0 })
  assert.equal(canAddAd({ adEligible: true, ad: null }), true)
  for (const s of ["ended", "failed"] as const) assert.equal(canAddAd({ adEligible: true, ad: ad(s) }), true, s)
  for (const s of ["planned", "active", "paused"] as const) assert.equal(canAddAd({ adEligible: true, ad: ad(s) }), false, s)
  assert.equal(canAddAd({ adEligible: false, ad: null }), false)
  assert.equal(canAddAd({ ad: null }), false, "an older kun says nothing")
})

test("only a published post's ad starts at once", () => {
  assert.equal(startsNow({ state: "published" }), true)
  for (const state of ["scheduled", "paused", "waiting"] as const) assert.equal(startsNow({ state }), false, state)
})

test("why a post cannot take an ad, and nothing to say when it can or already has one", () => {
  const post = (o: Partial<QueuedVariant>) => itemOfVariant({ id: "p", kind: "scheduled", brand: "balqalam", channel: "facebook", text: "p", mediaUrls: ["https://cdn.x/a.mp4"], when: "2026-12-31T18:30:00Z", ...o })
  assert.equal(adBlock(post({ adEligible: true })), null)
  assert.equal(adBlock(post({ ad: { id: "a", state: "active", dollars: 6, days: 3, spent: 0 } })), null)
  assert.equal(adBlock(post({ mediaUrls: ["https://cdn.x/a.png"] })), "video")
  assert.equal(adBlock(post({ channel: "tiktok" })), "channel")
  assert.equal(adBlock(post({ kind: "failed" })), "failed")
  assert.equal(adBlock({ ...post({}), state: "waiting", channel: null }), "schedule")
})
