// node --test src/components/meeting/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { addressesOf, gridCols, guestRoomOf, guestUrlOf, initialOf, inviteText, whatsappUrl, withUid, isMeeting, joinErrorText, MEET_LOCATION, meetingHref, meetingLocation, newMeetingUid, noteTitleFor, parseJoinInput, quickTitle, withGuestLine } from "./pure.ts"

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

const URL1 = "https://kun.databayt.org/en/meet/machine-0123456789abcdef01234567?k=abcdefghijklmnopqrstuv"

test("meetingLocation: still a meeting, carries the link, fits the calendar's limit", () => {
  const loc = meetingLocation(URL1)
  assert.equal(loc, `Kun meeting · اجتماع كن — ${URL1}`)
  assert.equal(isMeeting(loc), true)
  assert.ok(loc.length <= 300)
  assert.equal(guestUrlOf(loc), URL1)
})

test("meetingLocation: a link that cannot fit is dropped, not cut", () => {
  const loc = meetingLocation(`https://kun.databayt.org/${"x".repeat(300)}`)
  assert.equal(loc, MEET_LOCATION)
  assert.equal(guestUrlOf(loc), null)
})

test("guestUrlOf: the https link or nothing", () => {
  assert.equal(guestUrlOf(MEET_LOCATION), null)
  assert.equal(guestUrlOf(""), null)
  assert.equal(guestUrlOf(null), null)
  assert.equal(guestUrlOf("Office"), null)
  assert.equal(guestUrlOf(`Join from a browser: ${URL1}\nthanks`), URL1)
  assert.equal(guestUrlOf("http://insecure.example/x"), null)
})

test("newMeetingUid: a uuid at databayt.org, different each time", () => {
  const a = newMeetingUid()
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}@databayt\.org$/)
  assert.notEqual(a, newMeetingUid())
})

test("withGuestLine: one line in each language, once", () => {
  const d = withGuestLine("Agenda", URL1)
  assert.equal(d, `Agenda\n\nJoin from a browser: ${URL1}\nللانضمام من المتصفح: ${URL1}`)
  assert.equal(withGuestLine(d, URL1), d)
  assert.equal(withGuestLine("", URL1), `Join from a browser: ${URL1}\nللانضمام من المتصفح: ${URL1}`)
})

test("parseJoinInput takes a bare code, a room link or a guest link", () => {
  assert.equal(parseJoinInput("  abc-123@databayt.org "), "abc-123@databayt.org")
  assert.equal(parseJoinInput("https://kun.databayt.org/en/meeting/?uid=u1%40databayt.org&t=Hi"), "u1@databayt.org")
  assert.equal(parseJoinInput("https://kun.databayt.org/meet/room-9"), "room-9")
  assert.equal(parseJoinInput("https://kun.databayt.org/join?code=xyz"), "xyz")
})

test("parseJoinInput refuses empty text, several words and a link with no code", () => {
  assert.equal(parseJoinInput(""), null)
  assert.equal(parseJoinInput("   "), null)
  assert.equal(parseJoinInput("two words"), null)
  assert.equal(parseJoinInput("https://kun.databayt.org/"), null)
  assert.equal(parseJoinInput("https://kun.databayt.org/meeting"), null)
})

test("quickTitle speaks both languages", () => {
  assert.equal(quickTitle("en"), "Kun meeting")
  assert.equal(quickTitle("ar"), "اجتماع كن")
})

const ROOM = "machine-0123456789abcdef01234567"
const GUEST = `https://kun.databayt.org/en/meet/${ROOM}?k=aaaaaaaaaaaaaaaaaaaaaa`

test("a guest link pasted into the app gives back the uid it was made for, so everyone is in one room", () => {
  const uid = newMeetingUid()
  const full = withUid(GUEST, uid)
  assert.equal(parseJoinInput(full), uid)
  assert.equal(new URL(full).searchParams.get("k"), "a".repeat(22))
  assert.ok(meetingLocation(full).endsWith(full), "it fits an event's place")
  assert.equal(withUid("not a link", uid), "not a link")
})

test("a guest link without a uid never joins a room named after the room", () => {
  assert.equal(parseJoinInput(GUEST), null)
  assert.equal(parseJoinInput(ROOM), null)
  assert.equal(guestRoomOf(` ${GUEST} `), ROOM)
  assert.equal(guestRoomOf(withUid(GUEST, "u")), null)
  assert.equal(guestRoomOf("http://kun.databayt.org/en/meet/" + ROOM), null)
  assert.equal(guestRoomOf("u1@databayt.org"), null)
})

test("an invitation carries the link once, in both languages, and WhatsApp gets it whole", () => {
  const text = inviteText(" Plan ", GUEST)
  assert.ok(text.startsWith("Plan\n\n") && text.split(GUEST).length === 2 && /[\u0600-\u06ff]/.test(text))
  assert.equal(new URL(whatsappUrl(text)).searchParams.get("text"), text)
})

test("addresses are split, counted once and checked", () => {
  assert.deepEqual(addressesOf("a@b.co, c@d.org؛ a@b.co"), { list: ["a@b.co", "c@d.org"], ok: true })
  assert.equal(addressesOf("a@b.co bob").ok, false)
  assert.equal(addressesOf("  ").ok, false)
})

test("only a meeting just made asks for its invitation", () => {
  assert.equal(new URL(meetingHref("en", "u", "T", true), "https://x").searchParams.get("new"), "1")
  assert.equal(new URL(meetingHref("en", "u", "T"), "https://x").searchParams.get("new"), null)
})
