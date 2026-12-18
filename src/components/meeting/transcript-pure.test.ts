import assert from "node:assert/strict"
import { test } from "node:test"

import { Batcher, TOPIC, announceBytes, applyAnnounce, batchSamples, clockOf, diffTaps, dropAnnouncer, headerValue, inTime, parseAnnounce, speakerName } from "./transcript-pure.ts"

test("an announcement round-trips and a stranger's message is not one", () => {
  assert.equal(TOPIC, "kun.transcribing")
  assert.deepEqual(parseAnnounce(announceBytes(true, "علي")), { on: true, by: "علي" })
  assert.deepEqual(parseAnnounce(announceBytes(false, "x")), { on: false, by: "" })
  for (const bad of ["", "nope", "null", "[]", '{"on":"yes"}', "{}"]) assert.equal(parseAnnounce(new TextEncoder().encode(bad)), null, bad)
  assert.equal(parseAnnounce(announceBytes(true, "x".repeat(500)))?.by.length, 80)
})

test("announcers follow the messages and the leavers", () => {
  let s = applyAnnounce(new Map(), "a", { on: true, by: "Alice" })
  s = applyAnnounce(s, "b", { on: true, by: "" })
  assert.deepEqual([...s], [["a", "Alice"], ["b", "b"]])
  assert.equal(applyAnnounce(s, "a", { on: true, by: "Alice" }), s, "the same message again changes nothing")
  assert.equal(applyAnnounce(s, undefined, { on: false, by: "" }), s)
  assert.equal(applyAnnounce(s, "a", null), s)
  s = applyAnnounce(s, "a", { on: false, by: "" })
  assert.deepEqual([...s.keys()], ["b"])
  assert.equal(dropAnnouncer(s, "zed"), s)
  assert.equal(dropAnnouncer(s, "b").size, 0)
})

test("frames are batched to about 100 ms", () => {
  assert.equal(batchSamples(48_000), 4_800)
  assert.equal(batchSamples(44_100), 4_410)
  const b = new Batcher(300)
  const frame = new Float32Array(128).fill(0.5)
  assert.equal(b.push(frame), null)
  assert.equal(b.push(frame), null)
  const out = b.push(frame)
  assert.equal(out?.length, 384)
  assert.equal(b.flush(), null)
  b.push(new Float32Array([1, 2]))
  assert.deepEqual([...(b.flush() ?? [])], [1, 2])
})

test("the taps follow the room: new tracks, swapped tracks, and people who left", () => {
  const none = new Map<string, string>()
  assert.deepEqual(diffTaps(none, new Map([["a", "t1"]])), { attach: ["a"], detach: [], end: [] })
  assert.deepEqual(diffTaps(new Map([["a", "t1"]]), new Map([["a", "t1"]])), { attach: [], detach: [], end: [] })
  assert.deepEqual(diffTaps(new Map([["a", "t1"]]), new Map([["a", "t2"]])), { attach: ["a"], detach: ["a"], end: [] })
  assert.deepEqual(diffTaps(new Map([["a", "t1"], ["b", "t2"]]), new Map([["b", "t2"], ["c", "t3"]])), { attach: ["c"], detach: ["a"], end: ["a"] })
})

test("header values are plain ASCII and names keep their letters", () => {
  assert.match(headerValue("علي B"), /^[\x20-\x7e]+$/)
  assert.equal(decodeURIComponent(headerValue("علي B")), "علي B")
  assert.equal(speakerName("  Alice ", "id"), "Alice")
  assert.equal(speakerName("", "id"), "id")
  assert.equal(speakerName(undefined, "id"), "id")
})

test("the clock", () => {
  assert.equal(clockOf(0), "00:00")
  assert.equal(clockOf(65_400), "01:05")
  assert.equal(clockOf(3_725_000), "1:02:05")
  assert.equal(clockOf(-5), "00:00")
})

test("a line goes where it was said, and equal times keep their order", () => {
  const at = (atMs: number, id = "") => ({ atMs, id })
  assert.deepEqual(inTime([at(1), at(5)], at(3)).map((l) => l.atMs), [1, 3, 5])
  assert.deepEqual(inTime([at(2, "a")], at(2, "b")).map((l) => l.id), ["a", "b"])
  assert.deepEqual(inTime([], at(0)), [at(0)])
})
