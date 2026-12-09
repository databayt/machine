// node --test src/components/calendar/zone.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { visibleDays } from "./days.ts"
import { agendaOf, eventsOn, instantOf, isoOf, localParts, occursOn, offsetAt, rangeFor, spanOf } from "./zone.ts"
import type { CalEvent } from "./types.ts"

function ev(over: Partial<CalEvent> = {}): CalEvent {
  return {
    uid: "u@x",
    calendar: "/c/",
    href: "/c/u.ics",
    etag: '"e"',
    title: "Standup",
    location: "",
    description: "",
    start: "2026-12-20T09:00:00Z",
    end: "2026-12-20T10:00:00Z",
    allDay: false,
    zone: "",
    recurring: false,
    complex: false,
    cancelled: false,
    organizer: null,
    guests: [],
    mine: null,
    ...over,
  }
}

test("zones: offsets and the clock an instant shows", () => {
  const t = Date.parse("2026-12-20T09:00:00Z")
  assert.equal(offsetAt(t, "UTC"), 0)
  assert.equal(offsetAt(t, "Asia/Dubai"), 240)
  assert.equal(offsetAt(t, "America/New_York"), -300)
  assert.equal(offsetAt(Date.parse("2026-07-01T12:00:00Z"), "America/New_York"), -240)
  assert.deepEqual(localParts(t, "Asia/Dubai"), { day: "2026-12-20", minutes: 13 * 60 })
  assert.deepEqual(localParts(Date.parse("2026-12-20T22:30:00Z"), "Asia/Dubai"), { day: "2026-12-21", minutes: 2 * 60 + 30 })
  assert.deepEqual(localParts(Date.parse("2026-12-20T00:00:00Z"), "UTC"), { day: "2026-12-20", minutes: 0 })
})

test("a wall-clock time round-trips to its instant, across a change of clocks", () => {
  assert.equal(isoOf(instantOf("2026-12-20", 13 * 60, "Asia/Dubai")), "2026-12-20T09:00:00Z")
  assert.equal(isoOf(instantOf("2026-12-20", 0, "UTC")), "2026-12-20T00:00:00Z")
  for (const [day, min, tz] of [
    ["2026-03-08", 60, "America/New_York"],
    ["2026-03-08", 3 * 60, "America/New_York"],
    ["2026-11-01", 30, "America/New_York"],
    ["2026-12-20", 23 * 60 + 59, "Africa/Khartoum"],
    ["2026-06-15", 0, "Pacific/Auckland"],
  ] as const) {
    const back = localParts(instantOf(day, min, tz), tz)
    assert.deepEqual(back, { day, minutes: min }, `${day} ${min} ${tz}`)
  }
  // The hour the clocks skip (2:30 on the spring-forward day) reads by the offset before: 3:30 after.
  assert.deepEqual(localParts(instantOf("2026-03-08", 2 * 60 + 30, "America/New_York"), "America/New_York"), { day: "2026-03-08", minutes: 3 * 60 + 30 })
})

test("spans: timed, across midnight, ending at midnight, all-day", () => {
  assert.deepEqual(spanOf(ev(), "UTC"), { startDay: "2026-12-20", endDay: "2026-12-20", startMin: 540, endMin: 600, allDay: false })
  // 22:00–01:00 Dubai: the same instants shown in another zone move days.
  const night = ev({ start: "2026-12-20T18:00:00Z", end: "2026-12-20T21:00:00Z" })
  assert.deepEqual(spanOf(night, "Asia/Dubai"), { startDay: "2026-12-20", endDay: "2026-12-21", startMin: 22 * 60, endMin: 60, allDay: false })
  // Ending exactly at midnight stays on the first day.
  const late = ev({ start: "2026-12-20T22:00:00Z", end: "2026-12-21T00:00:00Z" })
  assert.deepEqual(spanOf(late, "UTC"), { startDay: "2026-12-20", endDay: "2026-12-20", startMin: 1320, endMin: 1440, allDay: false })
  const days = ev({ allDay: true, start: "2026-12-22", end: "2026-12-24" })
  const s = spanOf(days, "Asia/Dubai")
  assert.deepEqual(s, { startDay: "2026-12-22", endDay: "2026-12-23", startMin: 0, endMin: 1440, allDay: true })
  assert.ok(occursOn(s, "2026-12-23") && !occursOn(s, "2026-12-24"))
})

test("eventsOn: all-day first, then by start, in the viewer's zone", () => {
  const list = [ev({ title: "B", start: "2026-12-20T11:00:00Z", end: "2026-12-20T12:00:00Z", href: "b" }), ev({ title: "A" }), ev({ allDay: true, title: "Day", start: "2026-12-20", end: "2026-12-21", href: "d" })]
  assert.deepEqual(eventsOn(list, "2026-12-20", "UTC").map((e) => e.title), ["Day", "A", "B"])
  assert.equal(eventsOn(list, "2026-12-21", "UTC").length, 0)
  // 20:00Z is already the next day in Dubai.
  const late = [ev({ start: "2026-12-20T20:30:00Z", end: "2026-12-20T21:30:00Z" })]
  assert.equal(eventsOn(late, "2026-12-21", "Asia/Dubai").length, 1)
  assert.equal(eventsOn(late, "2026-12-20", "Asia/Dubai").length, 0)
})

test("the window to fetch covers every visible day, midnight to midnight in the viewer's zone", () => {
  assert.deepEqual(rangeFor("day", "2026-12-20", 1, "UTC"), { from: "2026-12-20T00:00:00Z", to: "2026-12-21T00:00:00Z" })
  assert.deepEqual(rangeFor("week", "2026-12-20", 1, "UTC"), { from: "2026-12-14T00:00:00Z", to: "2026-12-21T00:00:00Z" })
  assert.deepEqual(rangeFor("week", "2026-12-20", 6, "Asia/Dubai"), { from: "2026-12-18T20:00:00Z", to: "2026-12-25T20:00:00Z" })
  const m = rangeFor("month", "2026-12-10", 1, "UTC")
  assert.deepEqual(m, { from: "2026-11-30T00:00:00Z", to: "2027-01-04T00:00:00Z" })
  assert.equal(visibleDays("month", "2026-12-10", 1).length, 35)
})

test("the agenda: what is left today, all-day first, cancelled and finished gone", () => {
  const now = Date.parse("2026-12-20T09:30:00Z")
  const list = [
    ev({ title: "Done", start: "2026-12-20T07:00:00Z", end: "2026-12-20T08:00:00Z", href: "1" }),
    ev({ title: "Running", href: "2" }),
    ev({ title: "Later", start: "2026-12-20T15:00:00Z", end: "2026-12-20T16:00:00Z", href: "3" }),
    ev({ title: "Cancelled", start: "2026-12-20T12:00:00Z", end: "2026-12-20T13:00:00Z", cancelled: true, href: "4" }),
    ev({ title: "Tomorrow", start: "2026-12-21T09:00:00Z", end: "2026-12-21T10:00:00Z", href: "5" }),
    ev({ title: "Day", allDay: true, start: "2026-12-20", end: "2026-12-21", href: "6" }),
  ]
  assert.deepEqual(agendaOf(list, now, "UTC", 1).map((e) => e.title), ["Day", "Running", "Later"])
  assert.deepEqual(agendaOf(list, now, "UTC", 2).map((e) => e.title), ["Day", "Running", "Later", "Tomorrow"])
})
