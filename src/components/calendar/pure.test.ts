// node --test src/components/calendar/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { BOXES } from "./config.ts"
import {
  addDays,
  addMonths,
  agendaOf,
  clipToDay,
  daysBetween,
  defaultBox,
  editable,
  emptyAllDay,
  emptyForm,
  errorCode,
  errorText,
  eventToForm,
  eventsOn,
  formToDraft,
  guestCounts,
  hrefFor,
  instantOf,
  isoOf,
  layoutDay,
  localParts,
  monthGrid,
  occursOn,
  offsetAt,
  parseDay,
  parseHhmm,
  rangeFor,
  readQuery,
  shiftDay,
  spanOf,
  splitGuests,
  startOfWeek,
  visibleDays,
  weekDays,
  weekStartFor,
  weekdayOf,
  whenText,
} from "./pure.ts"
import type { CalEvent } from "./types.ts"

const q = (s: string) => new URLSearchParams(s)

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
  assert.deepEqual(clipToDay(spanOf(night, "Asia/Dubai"), "2026-12-21"), { startMin: 0, endMin: 60 })
  assert.deepEqual(clipToDay(spanOf(night, "Asia/Dubai"), "2026-12-20"), { startMin: 1320, endMin: 1440 })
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

test("layout: lone events fill the width, overlaps share it, clusters are independent", () => {
  const out = layoutDay([
    { id: "a", startMin: 540, endMin: 600 },
    { id: "b", startMin: 570, endMin: 660 },
    { id: "c", startMin: 600, endMin: 630 },
    { id: "d", startMin: 720, endMin: 780 },
  ])
  const by = Object.fromEntries(out.map((p) => [p.id, p]))
  assert.deepEqual(by.a, { id: "a", col: 0, cols: 2 })
  assert.deepEqual(by.b, { id: "b", col: 1, cols: 2 })
  // c starts when a ends: it takes a's column, still inside the cluster b keeps open.
  assert.deepEqual(by.c, { id: "c", col: 0, cols: 2 })
  assert.deepEqual(by.d, { id: "d", col: 0, cols: 1 })
})

test("layout: three at once make three columns; a short event is counted at its drawn height", () => {
  const three = layoutDay([
    { id: "a", startMin: 600, endMin: 700 },
    { id: "b", startMin: 610, endMin: 700 },
    { id: "c", startMin: 620, endMin: 700 },
  ])
  assert.deepEqual(three.map((p) => [p.col, p.cols]), [[0, 3], [1, 3], [2, 3]])
  // 10:00–10:05 is drawn 20 minutes tall, so an event at 10:10 overlaps it.
  const tiny = layoutDay([{ id: "a", startMin: 600, endMin: 605 }, { id: "b", startMin: 610, endMin: 660 }])
  assert.deepEqual(tiny.map((p) => p.cols), [2, 2])
  assert.deepEqual(layoutDay([]), [])
  // The same input in another order gives the same placement.
  const x = layoutDay([{ id: "b", startMin: 570, endMin: 660 }, { id: "a", startMin: 540, endMin: 600 }])
  assert.deepEqual(x.map((p) => p.id + p.col), ["a0", "b1"])
})

test("the window to fetch covers every visible day, midnight to midnight in the viewer's zone", () => {
  assert.deepEqual(rangeFor("day", "2026-12-20", 1, "UTC"), { from: "2026-12-20T00:00:00Z", to: "2026-12-21T00:00:00Z" })
  assert.deepEqual(rangeFor("week", "2026-12-20", 1, "UTC"), { from: "2026-12-14T00:00:00Z", to: "2026-12-21T00:00:00Z" })
  assert.deepEqual(rangeFor("week", "2026-12-20", 6, "Asia/Dubai"), { from: "2026-12-18T20:00:00Z", to: "2026-12-25T20:00:00Z" })
  const m = rangeFor("month", "2026-12-10", 1, "UTC")
  assert.deepEqual(m, { from: "2026-11-30T00:00:00Z", to: "2027-01-04T00:00:00Z" })
  assert.equal(visibleDays("month", "2026-12-10", 1).length, 35)
})

test("moving by a step: a day, a week, a month", () => {
  assert.equal(shiftDay("day", "2026-12-31", 1), "2027-01-01")
  assert.equal(shiftDay("week", "2026-12-20", -1), "2026-12-13")
  assert.equal(shiftDay("month", "2026-01-31", 1), "2026-02-28")
})

test("the address: view, day and mailbox, with safe fallbacks", () => {
  assert.deepEqual(readQuery(q("view=day&d=2026-12-20&box=sales"), "2026-12-01"), { view: "day", day: "2026-12-20", box: "sales" })
  assert.deepEqual(readQuery(q(""), "2026-12-01"), { view: "week", day: "2026-12-01", box: "hi" })
  assert.deepEqual(readQuery(q("view=year&d=nope&box=other"), "2026-12-01"), { view: "week", day: "2026-12-01", box: "hi" })
  assert.equal(readQuery(q("item=sales"), "2026-12-01").box, "sales")
  assert.equal(hrefFor("ar", { view: "month", day: "2026-12-20", box: "hi" }), "/ar/calendar/?view=month&d=2026-12-20&box=hi")
  assert.equal(defaultBox("sales"), "sales")
  assert.equal(defaultBox("Business"), "sales")
  assert.equal(defaultBox(""), "hi")
  assert.equal(BOXES[0].address, "hi@databayt.org")
})

test("the editor: a slot makes a form, a form makes a draft in the person's zone", () => {
  const f = { ...emptyForm("2026-12-20", 9 * 60 + 30), title: "  Planning  ", guests: "ada@x.org, b@y.org;  c@z.org" }
  assert.deepEqual([f.startTime, f.endTime, f.endDay], ["09:30", "10:30", "2026-12-20"])
  const d = formToDraft(f, "Asia/Dubai")
  assert.deepEqual(d, {
    title: "Planning",
    start: "2026-12-20T05:30:00Z",
    end: "2026-12-20T06:30:00Z",
    allDay: false,
    zone: "Asia/Dubai",
    location: "",
    description: "",
    guests: ["ada@x.org", "b@y.org", "c@z.org"],
  })
  // A slot at the end of the day runs into the next morning.
  const late = emptyForm("2026-12-20", 23 * 60 + 30)
  assert.deepEqual([late.endDay, late.endTime], ["2026-12-21", "00:30"])
})

test("the editor refuses what cannot be an event", () => {
  const ok = { ...emptyForm("2026-12-20", 540), title: "x" }
  assert.ok(formToDraft(ok, "UTC"))
  assert.equal(formToDraft({ ...ok, title: "   " }, "UTC"), null)
  assert.equal(formToDraft({ ...ok, endTime: "09:00" }, "UTC"), null)
  assert.equal(formToDraft({ ...ok, endTime: "08:00" }, "UTC"), null)
  assert.equal(formToDraft({ ...ok, startTime: "25:00" }, "UTC"), null)
  assert.equal(formToDraft({ ...ok, startDay: "nope" }, "UTC"), null)
})

test("an all-day form sends the day and the day after the last", () => {
  const f = { ...emptyAllDay("2026-12-22"), title: "Retreat", endDay: "2026-12-23" }
  const d = formToDraft(f, "Asia/Dubai")
  assert.deepEqual([d?.allDay, d?.start, d?.end], [true, "2026-12-22", "2026-12-24"])
  assert.equal(formToDraft({ ...f, endDay: "2026-12-21" }, "UTC"), null)
  // And an all-day event reads back into the same form.
  const e = ev({ allDay: true, start: "2026-12-22", end: "2026-12-24", title: "Retreat" })
  assert.deepEqual([eventToForm(e, "UTC").startDay, eventToForm(e, "UTC").endDay, eventToForm(e, "UTC").allDay], ["2026-12-22", "2026-12-23", true])
})

test("a timed event reads into a form and back to the same instants", () => {
  const e = ev({ start: "2026-12-20T18:00:00Z", end: "2026-12-20T21:00:00Z", guests: [{ name: "", addr: "ada@x.org", answer: "none", optional: false }] })
  const f = eventToForm(e, "Asia/Dubai")
  assert.deepEqual([f.startDay, f.startTime, f.endDay, f.endTime, f.guests], ["2026-12-20", "22:00", "2026-12-21", "01:00", "ada@x.org"])
  const d = formToDraft(f, "Asia/Dubai")
  assert.deepEqual([d?.start, d?.end], [e.start, e.end])
})

test("times and addresses typed by hand", () => {
  assert.equal(parseHhmm("9:05"), 545)
  assert.equal(parseHhmm("24:00"), null)
  assert.equal(parseHhmm("9"), null)
  assert.deepEqual(splitGuests("a@x.org،b@y.org ; c@z.org"), ["a@x.org", "b@y.org", "c@z.org"])
  assert.deepEqual(splitGuests("  "), [])
})

test("errors are codes; anything unknown is the general failure", () => {
  assert.equal(errorCode("changed"), "changed")
  assert.equal(errorCode("surprise"), "failed")
  assert.equal(errorCode(new Error("not_found")), "not_found")
  assert.match(errorText("changed").en, /changed/)
  assert.match(errorText(42).ar, /خطأ/)
})

test("who may change an event", () => {
  const solo = ev()
  assert.ok(editable(solo, "hi@databayt.org"))
  assert.ok(!editable(solo, "hi@databayt.org", true))
  assert.ok(!editable(ev({ complex: true }), "hi@databayt.org"))
  const meeting = ev({ guests: [{ name: "", addr: "a@x.org", answer: "none", optional: false }], organizer: { name: "", addr: "Hi@databayt.org" } })
  assert.ok(editable(meeting, "hi@databayt.org"))
  assert.ok(!editable(meeting, "sales@databayt.org"))
  assert.ok(!editable({ ...meeting, organizer: null }, "hi@databayt.org"))
})

test("guest counts and the words for a time", () => {
  assert.deepEqual(
    guestCounts([
      { name: "", addr: "a", answer: "accepted", optional: false },
      { name: "", addr: "b", answer: "accepted", optional: false },
      { name: "", addr: "c", answer: "none", optional: true },
    ]),
    { none: 1, accepted: 2, tentative: 0, declined: 0 },
  )
  assert.match(whenText(ev(), "UTC", "en", "All day"), /9:00\s?AM\s?–\s?10:00\s?AM/)
  assert.match(whenText(ev({ allDay: true, start: "2026-12-22", end: "2026-12-23" }), "UTC", "en", "All day"), /All day/)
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
