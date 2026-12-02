// node --test src/components/meeting/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { gridCols, initialOf, isMeeting, joinErrorText, MEET_LOCATION, meetingHref, noteTitleFor } from "./pure.ts"

test("the meeting location is the one the switch writes, and isMeeting reads it back", () => {
  assert.equal(MEET_LOCATION, "Kun meeting · اجتماع كن")
  assert.equal(isMeeting(MEET_LOCATION), true)
  assert.equal(isMeeting("  Kun meeting"), true)
  assert.equal(isMeeting("Kun meeting room 2"), true)
})

test("isMeeting is false for any other place", () => {
  assert.equal(isMeeting(""), false)
  assert.equal(isMeeting("Office"), false)
  assert.equal(isMeeting("Join the Kun meeting"), false)
  assert.equal(isMeeting(null), false)
  assert.equal(isMeeting(undefined), false)
})

test("meetingHref encodes the uid and the title", () => {
  assert.equal(meetingHref("en", "abc@x", "Weekly sync"), "/en/meeting/?uid=abc%40x&t=Weekly%20sync")
  assert.equal(meetingHref("ar", "u", "اجتماع"), "/ar/meeting/?uid=u&t=%D8%A7%D8%AC%D8%AA%D9%85%D8%A7%D8%B9")
  assert.equal(meetingHref("en", "a&b=c", "x&y"), "/en/meeting/?uid=a%26b%3Dc&t=x%26y")
})

test("noteTitleFor: the title, else Meeting", () => {
  assert.equal(noteTitleFor("Sync", "en"), "Sync")
  assert.equal(noteTitleFor("  ", "en"), "Meeting")
  assert.equal(noteTitleFor(null, "ar"), "اجتماع")
})

test("initialOf: the first letter, upper-cased; a placeholder for nothing", () => {
  assert.equal(initialOf("sara"), "S")
  assert.equal(initialOf("  عمر"), "ع")
  assert.equal(initialOf(""), "?")
  assert.equal(initialOf("😀 x"), "😀")
})

test("gridCols grows with the room", () => {
  assert.deepEqual([0, 1, 2, 4, 5, 9, 10, 30].map(gridCols), [1, 1, 2, 2, 3, 3, 4, 4])
})

test("joinErrorText: the 503 is translated, other strings pass through, nothing is general", () => {
  assert.equal(joinErrorText("meetings are not set up on kun yet").en, "Meetings are not set up on kun yet.")
  assert.match(joinErrorText("meetings are not set up on kun yet").ar, /[؀-ۿ]/)
  assert.equal(joinErrorText("kun said no").en, "kun said no")
  assert.equal(joinErrorText(undefined).en, "Could not join the meeting. Try again.")
})
