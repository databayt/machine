// node --test src/components/calendar/form.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { editable, emptyAllDay, emptyForm, eventToForm, formToDraft, parseHhmm, splitGuests } from "./form.ts"
import { addDays } from "./days.ts"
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
