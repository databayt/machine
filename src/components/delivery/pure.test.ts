// node --test src/components/delivery/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { count, hours, minutes, percent, perWeek, redSentence, tierMix } from "./pure.ts"

test("percent: one decimal at most, unknown as a dash", () => {
  assert.equal(percent(0.95), "95%")
  assert.equal(percent(0.877), "87.7%")
  assert.equal(percent(1), "100%")
  assert.equal(percent(0), "0%")
  assert.equal(percent(0.085), "8.5%")
  assert.equal(percent(null), "—")
  assert.equal(percent(Number.NaN), "—")
})

test("hours: under an hour is minutes, under two days whole hours, then days with a decimal", () => {
  assert.equal(hours(0.5, false), "30 min")
  assert.equal(hours(3, false), "3 h")
  assert.equal(hours(3.4, false), "3 h")
  assert.equal(hours(23.4, false), "23 h")
  assert.equal(hours(41.6, false), "42 h")
  assert.equal(hours(48, false), "2 d")
  assert.equal(hours(460.8, false), "19.2 d")
  assert.equal(hours(0, false), "0 min")
  assert.equal(hours(null, false), "—")
  assert.equal(hours(3, true), "3 س")
  assert.equal(hours(48, true), "2 يوم")
})

test("minutes: under an hour as is, longer as hours or days", () => {
  assert.equal(minutes(45, false), "45 min")
  assert.equal(minutes(190.5, false), "3 h")
  assert.equal(minutes(3000, false), "2.1 d")
  assert.equal(minutes(10, true), "10 د")
  assert.equal(minutes(undefined, false), "—")
})

test("count and perWeek round", () => {
  assert.equal(count(85.4), "85")
  assert.equal(count(null), "—")
  assert.equal(perWeek(4.66), "4.7")
  assert.equal(perWeek(5), "5")
})

test("tierMix keeps the non-empty tiers in a fixed order", () => {
  assert.deepEqual(tierMix({ ship: 5, show: 0, ask: 2, none: 1 }), [
    { key: "ship", n: 5 },
    { key: "ask", n: 2 },
    { key: "none", n: 1 },
  ])
  assert.deepEqual(tierMix({ ship: 0, show: 0, ask: 0, none: 0 }), [])
})

test("redSentence names the repo and, when known, how long", () => {
  assert.equal(redSentence("hogwarts", 3, false), "main is red in hogwarts, for 3 h")
  assert.equal(redSentence("hogwarts", 50, false), "main is red in hogwarts, for 2.1 d")
  assert.equal(redSentence("hogwarts", null, false), "main is red in hogwarts")
  assert.equal(redSentence("hogwarts", 3, true), "الفرع الرئيسي أحمر في hogwarts، منذ 3 س")
})
