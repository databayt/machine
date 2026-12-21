// node --test src/components/sales/span-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { agoText, unitText, waitText } from "./span-pure.ts"

test("English counts say the plural from two up", () => {
  assert.equal(unitText(1, "day", false), "1 day")
  assert.equal(unitText(0, "day", false), "0 days")
  assert.equal(unitText(3, "hour", false), "3 hours")
})

test("Arabic uses the one, the two, the plural to ten and the singular from eleven", () => {
  assert.equal(unitText(1, "day", true), "يوم")
  assert.equal(unitText(2, "day", true), "يومين")
  assert.equal(unitText(3, "day", true), "3 أيام")
  assert.equal(unitText(10, "day", true), "10 أيام")
  assert.equal(unitText(11, "day", true), "11 يومًا")
  assert.equal(unitText(2, "hour", true), "ساعتين")
  assert.equal(unitText(5, "minute", true), "5 دقائق")
  assert.equal(unitText(30, "minute", true), "30 دقيقة")
})

test("a wait is shown in its biggest whole unit", () => {
  assert.equal(waitText(0, false), "under a minute")
  assert.equal(waitText(59, false), "59 minutes")
  assert.equal(waitText(60, false), "1 hour")
  assert.equal(waitText(1439, false), "23 hours")
  assert.equal(waitText(1440, false), "1 day")
  assert.equal(waitText(4000, false), "2 days")
  assert.equal(waitText(4000, true), "يومين")
  assert.equal(waitText(-5, true), "أقل من دقيقة")
})

test("last progress reads today, or how many days ago", () => {
  assert.equal(agoText(0, false), "today")
  assert.equal(agoText(0, true), "اليوم")
  assert.equal(agoText(1, false), "1 day ago")
  assert.equal(agoText(9, false), "9 days ago")
  assert.equal(agoText(1, true), "منذ يوم")
  assert.equal(agoText(2, true), "منذ يومين")
  assert.equal(agoText(9, true), "منذ 9 أيام")
})
