// node --test src/components/calendar/words.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { errorCode, errorText, guestCounts, whenText } from "./words.ts"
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

test("errors are codes; anything unknown is the general failure", () => {
  assert.equal(errorCode("changed"), "changed")
  assert.equal(errorCode("surprise"), "failed")
  assert.equal(errorCode(new Error("not_found")), "not_found")
  assert.match(errorText("changed").en, /changed/)
  assert.match(errorText(42).ar, /خطأ/)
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
