import assert from "node:assert/strict"
import { test } from "node:test"

import { type Stop, STOPS, STOP_LINE, STOP_NOTE, nextStop, opensWithSlash, startMode, stopOf } from "./permission-pure.ts"

const ALL = { bypass: true, free: true, long: true }
const round = (from: Stop, offer: typeof ALL) => {
  const seen: Stop[] = [from]
  for (let i = 0; i < 7; i++) seen.push(nextStop(seen.at(-1)!, offer))
  return seen
}

test("shift+tab goes from bypass through free, long and the other modes, and back", () => {
  assert.deepEqual(round("bypass", ALL), ["bypass", "free", "long", "manual", "acceptedits", "plan", "auto", "bypass"])
})

test("what a chat may not have is passed over, and a stop it lost still moves on", () => {
  assert.ok(!round("auto", { ...ALL, bypass: false }).includes("bypass"))
  assert.equal(nextStop("bypass", { bypass: true, free: false, long: false }), "manual")
  assert.equal(nextStop("free", { bypass: true, free: false, long: false }), "manual")
  assert.equal(nextStop("bypass", { bypass: true, free: false, long: true }), "long")
})

test("the line says what the next message is sent with", () => {
  assert.equal(stopOf("plan", false, false), "plan")
  assert.equal(stopOf("bypass", true, false), "free")
  assert.equal(stopOf("bypass", true, true), "long")
  assert.equal(startMode("bypass", false), "auto")
  assert.equal(startMode("readonly", true), "bypass")
  assert.equal(startMode("plan", false), "plan")
})

test("every stop has its line and its note in both languages", () => {
  assert.equal(STOP_LINE.bypass.en, "bypass permissions on")
  for (const s of STOPS) for (const c of [STOP_LINE[s], STOP_NOTE[s]]) assert.ok(c.en && /[\u0600-\u06ff]/.test(c.ar), s)
})

test("a skill opens with a slash; a path and a sentence do not", () => {
  for (const yes of ["/qa admission", "/behalf", " /figma:figma-use x", "/compact\nkeep the plan"]) assert.ok(opensWithSlash(yes), yes)
  for (const no of ["/Users/me/a.png is wrong", "run /qa", "/ hi", "/1", "//x", ""]) assert.ok(!opensWithSlash(no), no)
})
