// node --test src/components/sales/line-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { MAX_CAP, canGiveBack, canTakeOver, fromSchool, isStopped, parseCap, quietText, sendsMore, sortChats, toggleOf, waitsForPerson, waveChange, codeText, mergePair, pairStep } from "./line-pure.ts"
import type { ChatRow, LineState } from "./types.ts"

const line = (o: Partial<LineState> = {}): LineState => ({ paused: false, dailyCap: 40, quietStart: "22:00", quietEnd: "07:00", tz: "Africa/Khartoum", stoppedWaves: [], sentToday: 3, ...o })
const chat = (companyId: string, o: Partial<ChatRow> = {}): ChatRow => ({ companyId, phoneMasked: "•••12", wave: "w1", stage: "warm", mode: "agent", lastAt: "2026-12-10T10:00:00Z", lastFrom: "out", optedOut: false, ...o })

test("only the changes that make the line send more ask a yes", () => {
  assert.equal(sendsMore({ action: "pause" }), false)
  assert.equal(sendsMore({ action: "stopWave", wave: "w1" }), false)
  assert.equal(sendsMore({ action: "resume" }), true)
  assert.equal(sendsMore({ action: "startWave", wave: "w1" }), true)
  assert.equal(sendsMore({ action: "setCap", cap: 10 }), true)
})

test("a cap is whole digits up to the most the line allows", () => {
  assert.equal(parseCap(" 40 "), 40)
  assert.equal(parseCap("0"), 0)
  assert.equal(parseCap(String(MAX_CAP)), MAX_CAP)
  assert.equal(parseCap(String(MAX_CAP + 1)), null)
  for (const bad of ["", "-1", "1.5", "4e2", "abc", "1234", "٤٠"]) assert.equal(parseCap(bad), null, bad)
})

test("the pause button turns the line the other way, and a wave stops or starts from where it is", () => {
  assert.deepEqual(toggleOf(line()), { action: "pause" })
  assert.deepEqual(toggleOf(line({ paused: true })), { action: "resume" })
  assert.equal(isStopped(line({ stoppedWaves: ["w2"] }), "w2"), true)
  assert.equal(isStopped(null, "w2"), false)
  assert.deepEqual(waveChange(line(), "w2"), { action: "stopWave", wave: "w2" })
  assert.deepEqual(waveChange(line({ stoppedWaves: ["w2"] }), "w2"), { action: "startWave", wave: "w2" })
})

test("quiet hours read as a range, or nothing", () => {
  assert.equal(quietText(line()), "22:00 – 07:00")
  assert.equal(quietText(line({ quietEnd: "" })), "")
})

test("a person takes over a chat the agent has, and gives back one they have; an opted-out school is left alone", () => {
  assert.equal(canTakeOver(chat("a")), true)
  assert.equal(canTakeOver(chat("a", { mode: "human" })), false)
  assert.equal(canTakeOver(chat("a", { optedOut: true })), false)
  assert.equal(canGiveBack(chat("a", { mode: "human" })), true)
  assert.equal(canGiveBack(chat("a")), false)
  assert.equal(canGiveBack(chat("a", { mode: "human", optedOut: true })), false)
  assert.equal(waitsForPerson(chat("a", { mode: "human", lastFrom: "in" })), true)
  assert.equal(waitsForPerson(chat("a", { mode: "human", lastFrom: "out" })), false)
  assert.equal(waitsForPerson(chat("a", { mode: "agent", lastFrom: "in" })), false)
  assert.equal(waitsForPerson(chat("a", { stage: "handoff" })), true, "a handoff waits for a person")
  assert.equal(waitsForPerson(chat("a", { stage: "handoff", optedOut: true })), false)
})

test("chats waiting or with the school's last word come first, the newest first, opted-out last", () => {
  const rows = [
    chat("old-agent", { lastAt: "2026-12-09T10:00:00Z" }),
    chat("opted", { optedOut: true, lastFrom: "in", lastAt: "2026-12-10T12:00:00Z" }),
    chat("school-old", { lastFrom: "in", lastAt: "2026-12-08T10:00:00Z" }),
    chat("school-new", { lastFrom: "in", lastAt: "2026-12-10T11:00:00Z" }),
    chat("new-agent", { lastAt: "2026-12-10T09:00:00Z" }),
  ]
  assert.deepEqual(sortChats(rows).map((c) => c.companyId), ["school-new", "school-old", "new-agent", "old-agent", "opted"])
  assert.deepEqual(rows.map((c) => c.companyId)[0], "old-agent", "the input is not reordered")
})

test("a message is the school's when it came in", () => {
  assert.equal(fromSchool("in"), true)
  assert.equal(fromSchool("inbound"), true)
  assert.equal(fromSchool("out"), false)
  assert.equal(fromSchool(""), false)
})

test("linking: the code stays on screen until the bridge opens", () => {
  const asked = { state: "connecting", code: "ABCD1234", qr: "" }
  const later = mergePair(asked, { state: "connecting", code: "", qr: "" })
  assert.equal(later.code, "ABCD1234")
  assert.equal(pairStep(later), "waiting")
  assert.equal(pairStep(mergePair(later, { state: "open", code: "", qr: "" })), "linked")
  assert.equal(pairStep({ state: "close", code: "", qr: "" }), "idle")
  assert.equal(codeText("ABCD1234"), "ABCD-1234")
})
