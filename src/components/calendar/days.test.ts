// node --test src/components/calendar/days.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { addDays, addMonths, daysBetween, monthGrid, parseDay, shiftDay, startOfWeek, visibleDays, weekDays, weekStartFor, weekdayOf } from "./days.ts"


test("days: parse, add, weekday", () => {
  assert.equal(parseDay("2026-12-20"), "2026-12-20")
  for (const bad of ["2026-02-30", "2026-13-01", "20261220", "", null, undefined, "2026-1-1"]) assert.equal(parseDay(bad), null)
  assert.equal(addDays("2026-12-31", 1), "2027-01-01")
  assert.equal(addDays("2024-03-01", -1), "2024-02-29")
  assert.equal(daysBetween("2026-12-20", "2026-12-25"), 5)
  assert.equal(weekdayOf("2026-12-20"), 0) // Sunday
  assert.equal(weekdayOf("1970-01-01"), 4) // Thursday
  assert.equal(weekdayOf("2026-12-19"), 6) // Saturday
})

test("months clamp the day", () => {
  assert.equal(addMonths("2026-01-31", 1), "2026-02-28")
  assert.equal(addMonths("2024-01-31", 1), "2024-02-29")
  assert.equal(addMonths("2026-12-15", 1), "2027-01-15")
  assert.equal(addMonths("2026-01-15", -2), "2025-11-15")
})

test("the week starts on Saturday for Arabic and Monday for English", () => {
  assert.equal(weekStartFor("ar"), 6)
  assert.equal(weekStartFor("en"), 1)
  // 2026-12-20 is a Sunday.
  assert.deepEqual(weekDays("2026-12-20", 6), ["2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"])
  assert.deepEqual(weekDays("2026-12-20", 1)[0], "2026-12-14")
  assert.equal(startOfWeek("2026-12-19", 6), "2026-12-19") // a Saturday opens its own week
  assert.equal(startOfWeek("2026-12-18", 6), "2026-12-12")
  assert.equal(weekDays("2026-12-20", 0).length, 7)
})

test("the month grid covers whole weeks from the 1st to the last", () => {
  const en = monthGrid("2026-12-10", 1) // Dec 1 2026 is a Tuesday; Dec 31 a Thursday
  assert.equal(en.month, "2026-12")
  assert.equal(en.weeks[0][0], "2026-11-30")
  assert.equal(en.weeks.at(-1)?.[6], "2027-01-03")
  assert.equal(en.weeks.length, 5)
  assert.ok(en.weeks.every((w) => w.length === 7))
  const ar = monthGrid("2026-12-10", 6)
  assert.equal(ar.weeks[0][0], "2026-11-28")
  // February 2027 starts on a Monday and has 28 days: four Monday weeks.
  assert.equal(monthGrid("2027-02-10", 1).weeks.length, 4)
  // A month that spans six weeks.
  assert.equal(monthGrid("2026-08-10", 1).weeks.length, 6)
})

test("moving by a step: a day, a week, a month", () => {
  assert.equal(shiftDay("day", "2026-12-31", 1), "2027-01-01")
  assert.equal(shiftDay("week", "2026-12-20", -1), "2026-12-13")
  assert.equal(shiftDay("month", "2026-01-31", 1), "2026-02-28")
})
