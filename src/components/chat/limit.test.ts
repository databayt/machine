import assert from "node:assert/strict"
import { test } from "node:test"

import { RESUME_PAD_MS, armFor, barOf, clockLabel, delayOf, limitOf, parseArms, parseReset, shadeOf, withArm, withoutArm } from "./limit-pure.ts"

// 2026-12-11 10:00:00 UTC = 13:00 in Asia/Riyadh (UTC+3, no DST).
const NOW = Date.UTC(2026, 11, 11, 10, 0, 0)

test("parseReset: a time of day in a named zone is the next such time", () => {
  // 9pm Riyadh = 18:00 UTC the same day
  assert.equal(parseReset("9pm (Asia/Riyadh)", NOW), Date.UTC(2026, 11, 11, 18, 0, 0))
  assert.equal(parseReset("9:30 PM (Asia/Riyadh)", NOW), Date.UTC(2026, 11, 11, 18, 30, 0))
  // 1pm Riyadh is now: the next one is tomorrow
  assert.equal(parseReset("1pm (Asia/Riyadh)", NOW), Date.UTC(2026, 11, 12, 10, 0, 0))
  assert.equal(parseReset("12am (UTC)", NOW), Date.UTC(2026, 11, 12, 0, 0, 0))
  assert.equal(parseReset("12pm (UTC)", NOW), Date.UTC(2026, 11, 11, 12, 0, 0))
  assert.equal(parseReset("21:00 (Asia/Riyadh)", NOW), Date.UTC(2026, 11, 11, 18, 0, 0))
})

test("parseReset: a date, an ISO time, and words with no time", () => {
  assert.equal(parseReset("Dec 15, 9am (Asia/Riyadh)", NOW), Date.UTC(2026, 11, 15, 6, 0, 0))
  assert.equal(parseReset("2026-12-08T21:00:00Z", NOW), Date.UTC(2026, 11, 8, 21, 0, 0))
  assert.equal(parseReset("tomorrow", NOW), null)
  assert.equal(parseReset("later today", NOW), null)
  // an unknown zone falls back to this computer's, it never throws
  assert.equal(typeof parseReset("9pm (Nowhere/Land)", NOW), "number")
})

test("limitOf: the texts Rust classifies, with the end read as a time", () => {
  const hit = limitOf("You’ve hit your limit · resets 9pm (Asia/Riyadh)", NOW)
  assert.equal(hit?.label, "9pm (Asia/Riyadh)")
  assert.equal(hit?.at, Date.UTC(2026, 11, 11, 18, 0, 0))
  assert.deepEqual(limitOf("usage limit reached", NOW), { at: null, label: null })
  assert.equal(limitOf("limit: try again at 9pm (UTC)", NOW)?.at, Date.UTC(2026, 11, 11, 21, 0, 0))
  assert.deepEqual(limitOf("limit:", NOW), { at: null, label: null })
  assert.equal(limitOf("Not logged in", NOW), null)
  assert.equal(limitOf("the build hit its limit of retries", NOW), null)
  assert.equal(limitOf("", NOW), null)
})

test("arms: kept per session, parsed safely, due after the reset plus 30 s", () => {
  const a = withArm(withArm([], { session: "s1", at: 100 }), { session: "s2", at: 200 })
  assert.equal(withArm(a, { session: "s1", at: 300 }).length, 2)
  assert.equal(armFor(withArm(a, { session: "s1", at: 300 }), "s1")?.at, 300)
  assert.deepEqual(withoutArm(a, "s1").map((x) => x.session), ["s2"])
  assert.deepEqual(parseArms(JSON.stringify(a)), a)
  assert.deepEqual(parseArms("garbage"), [])
  assert.deepEqual(parseArms(null), [])
  assert.deepEqual(parseArms('[{"session":"x"},{"session":"y","at":5}]'), [{ session: "y", at: 5 }])
  assert.equal(delayOf({ session: "s", at: 1000 }, 0), 1000 + RESUME_PAD_MS)
  assert.equal(delayOf({ session: "s", at: 1000 }, 5000 + RESUME_PAD_MS), 0)
})

test("shadeOf: amber at 80, red at 95", () => {
  assert.deepEqual([79, 80, 94, 95, 100].map(shadeOf), ["ok", "warn", "warn", "hot", "hot"])
})

test("barOf: hidden when missing or stale; a window that already reset is dropped", () => {
  const now = Math.floor(NOW / 1000)
  assert.equal(barOf(null, now), null)
  assert.equal(barOf({ updated_at: now - 6 * 3600 - 1, five_hour: { used_percentage: 10 } }, now), null)
  const bar = barOf({ updated_at: now - 60, five_hour: { used_percentage: 81.6, resets_at: now + 3600 }, seven_day: { used_percentage: 20, resets_at: now - 1 } }, now)
  assert.deepEqual(bar?.five, { pct: 82, shade: "warn", resetsAt: now + 3600 })
  assert.equal(bar?.week, null)
  assert.equal(barOf({ updated_at: now, five_hour: { used_percentage: 120 } }, now)?.five?.pct, 100)
  assert.equal(barOf({ updated_at: now }, now), null)
})

test("clockLabel: the time today, the day and time later", () => {
  assert.match(clockLabel(NOW + 3 * 3_600_000, NOW, false, "UTC"), /^1:00 PM$/)
  assert.match(clockLabel(NOW + 3 * 86_400_000, NOW, false, "UTC"), /^Mon 10:00 AM$/)
})
