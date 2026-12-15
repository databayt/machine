// node --test src/components/voice/converse-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { ALIVE_RMS, START, chatSignature, screenOf, batchSamples, createSeqQueue, decodePcm16, finalLines, initialState, reduce, rmsOf, type ConverseAction } from "./converse-pure.ts"

const run = (evs: ConverseAction[]) => evs.reduce(reduce, initialState)
const S = 1

test("idle -> listening -> thinking -> speaking -> listening", () => {
  let s = run([START])
  assert.equal(s.phase, "listening")
  s = reduce(s, { session: S, kind: "user_final", turn: 1, text: "hi", lang: "en" })
  assert.equal(s.phase, "thinking")
  s = reduce(s, { session: S, kind: "reply_audio", turn: 1, seq: 0, sample_rate: 24000, pcm: "" })
  assert.equal(s.phase, "speaking")
  s = reduce(s, { session: S, kind: "reply_done", turn: 1, source: "haiku" })
  assert.equal(s.phase, "listening")
})

test("barge_in goes back to listening; closed is final", () => {
  let s = run([START, { session: S, kind: "user_final", turn: 1, text: "a", lang: "en" }, { session: S, kind: "reply_audio", turn: 1, seq: 0, sample_rate: 24000, pcm: "" }])
  s = reduce(s, { session: S, kind: "barge_in", turn: 1 })
  assert.equal(s.phase, "listening")
  s = reduce(s, { session: S, kind: "closed" })
  assert.equal(s.phase, "closed")
  assert.equal(reduce(s, { session: S, kind: "interim", text: "x" }), s)
})

test("interim replaces the grey line, user_final firms it", () => {
  let s = run([START, { session: S, kind: "interim", text: "open" }, { session: S, kind: "interim", text: "open the door" }])
  assert.deepEqual(s.lines, [{ who: "you", text: "open the door", final: false }])
  s = reduce(s, { session: S, kind: "user_final", turn: 1, text: "Open the door.", lang: "en" })
  assert.deepEqual(s.lines, [{ who: "you", text: "Open the door.", final: true, turn: 1 }])
  s = reduce(s, { session: S, kind: "interim", text: "and" })
  assert.equal(s.lines.length, 2)
  assert.equal(s.lines[1].final, false)
})

test("reply_delta appends to the kun line of its turn", () => {
  let s = run([START, { session: S, kind: "user_final", turn: 1, text: "q", lang: "en" }])
  s = reduce(s, { session: S, kind: "reply_delta", turn: 1, text: "Sure, " })
  s = reduce(s, { session: S, kind: "reply_delta", turn: 1, text: "done." })
  assert.deepEqual(s.lines[1], { who: "kun", text: "Sure, done.", final: false, turn: 1 })
  s = reduce(s, { session: S, kind: "reply_done", turn: 1, source: "local" })
  assert.equal(s.lines[1].final, true)
  s = reduce(s, { session: S, kind: "user_final", turn: 2, text: "again", lang: "en" })
  s = reduce(s, { session: S, kind: "reply_delta", turn: 2, text: "ok" })
  assert.equal(s.lines.length, 4)
  assert.equal(s.lines[1].text, "Sure, done.")
})

test("handoff, silent input, error are recorded", () => {
  let s = run([START, { session: S, kind: "handed_off", turn: 1, dept: "tech", text: "fix it" }, { session: S, kind: "silent_input" }, { session: S, kind: "error", msg: "boom" }])
  assert.deepEqual(s.handoff, { dept: "tech", text: "fix it", turn: 1 })
  assert.equal(s.silent, true)
  assert.equal(s.error, "boom")
  s = reduce(s, { session: S, kind: "level", rms: 0.3 })
  assert.equal(s.silent, false)
})

test("a quiet room still clears the dead-mic notice, true silence does not", () => {
  const dead = run([START, { session: S, kind: "silent_input" }])
  assert.equal(reduce(dead, { session: S, kind: "level", rms: ALIVE_RMS / 2 }).silent, true)
  assert.equal(reduce(dead, { session: S, kind: "level", rms: ALIVE_RMS }).silent, false, "the level Rust stops calling dead")
  assert.equal(reduce(dead, { session: S, kind: "level", rms: 0.001 }).silent, false)
})

test("finalLines drops grey and empty lines", () => {
  const f = finalLines([
    { who: "you", text: "a", final: true },
    { who: "you", text: "b", final: false },
    { who: "kun", text: " ", final: true },
    { who: "kun", text: "c", final: false },
  ])
  assert.deepEqual(f.map((l) => l.text), ["a", "c"])
})

test("decodePcm16 reads little-endian signed samples", () => {
  const b = Buffer.from(Int16Array.from([0, 16384, -16384, -32768, 32767]).buffer).toString("base64")
  const out = decodePcm16(b)
  assert.equal(out.length, 5)
  assert.equal(out[0], 0)
  assert.equal(out[1], 0.5)
  assert.equal(out[2], -0.5)
  assert.equal(out[3], -1)
  assert.ok(out[4] < 1 && out[4] > 0.999)
  assert.equal(decodePcm16("").length, 0)
})

test("rmsOf and batchSamples", () => {
  assert.equal(rmsOf([]), 0)
  assert.equal(rmsOf([1, -1, 1, -1]), 1)
  assert.equal(batchSamples(48000), 4800)
})

test("seq queue releases in order and holds a gap", () => {
  const q = createSeqQueue<string>()
  assert.deepEqual(q.push(1, 1, "b"), [])
  assert.deepEqual(q.push(1, 0, "a"), ["a", "b"])
  assert.deepEqual(q.push(1, 3, "d"), [])
  assert.deepEqual(q.push(1, 2, "c"), ["c", "d"])
  assert.deepEqual(q.push(1, 2, "dup"), [])
})

test("seq queue: flush releases the rest sorted, drop forgets, a stuck gap is skipped", () => {
  const q = createSeqQueue<number>()
  q.push(1, 2, 2)
  q.push(1, 1, 1)
  assert.deepEqual(q.flush(1), [1, 2])
  q.push(2, 1, 10)
  q.drop(2)
  assert.deepEqual(q.flush(2), [])
  const g = createSeqQueue<number>()
  g.push(5, 1, 1)
  g.push(5, 2, 2)
  g.push(5, 3, 3)
  assert.deepEqual(g.push(5, 4, 4), [1, 2, 3, 4])
})

test("a user_final that replaces a turn takes its place, with its cancelled reply", () => {
  const s = run([
    START,
    { session: S, kind: "user_final", turn: 1, text: "one", lang: "en" },
    { session: S, kind: "reply_delta", turn: 1, text: "partial" },
    { session: S, kind: "barge_in", turn: 1 },
    { session: S, kind: "user_final", turn: 2, text: "one two", lang: "en", replaces: 1 },
  ])
  assert.deepEqual(
    s.lines.map((l) => [l.who, l.text, l.turn]),
    [["you", "one two", 2]],
  )
  assert.equal(s.phase, "thinking")
})

test("screenOf drops the language and the slashes", () => {
  assert.equal(screenOf("/en/chat/"), "chat")
  assert.equal(screenOf("/ar/settings/voice"), "settings/voice")
  assert.equal(screenOf("/en/"), "home")
  assert.equal(screenOf("/ar"), "home")
  assert.equal(screenOf("/"), "home")
  assert.equal(screenOf("/chat"), "chat")
})

test("screenOf refuses a name that is not a plain path", () => {
  assert.equal(screenOf("/en/my chat"), undefined)
  assert.equal(screenOf("/en/chat?x=1"), undefined)
  assert.equal(screenOf("/en/" + "a".repeat(65)), undefined)
  assert.equal(screenOf("/en/" + "a".repeat(64)), "a".repeat(64))
})

test("an error stays on screen until words are heard again, not for the rest of the conversation", () => {
  let s = run([START])
  s = reduce(s, { session: S, kind: "error", msg: "could not hear that" })
  assert.equal(s.error, "could not hear that")
  s = reduce(s, { session: S, kind: "level", rms: 0.2 })
  assert.equal(s.error, "could not hear that", "sound alone does not clear it")
  s = reduce(s, { session: S, kind: "user_final", turn: 1, text: "  ", lang: "en" })
  assert.equal(s.error, "could not hear that", "an empty piece does not clear it")
  s = reduce(s, { session: S, kind: "user_final", turn: 1, text: "hello", lang: "en" })
  assert.equal(s.error, null)
})

test("chatSignature tells a private chat, a new message and a grown one apart", () => {
  const a = [{ role: "user", text: "hi" }]
  assert.equal(chatSignature(null), "private")
  assert.notEqual(chatSignature(null), chatSignature([]))
  assert.equal(chatSignature(a), chatSignature([{ role: "user", text: "yo" }]))
  assert.notEqual(chatSignature(a), chatSignature([...a, { role: "assistant", text: "hello" }]))
  assert.notEqual(chatSignature(a), chatSignature([{ role: "user", text: "hi there" }]))
  // A capped tail that slid by one: same count, same last role and length, other text before it.
  const tail = (first: string) => [{ role: "user", text: first }, { role: "assistant", text: "ok" }]
  assert.notEqual(chatSignature(tail("one")), chatSignature(tail("three")))
})

test("a reply cut short keeps only what was heard of it", () => {
  let s = reduce(reduce(initialState, START), { kind: "user_final", session: 1, turn: 1, text: "q", lang: "en" })
  s = reduce(s, { kind: "reply_delta", session: 1, turn: 1, text: "One. Two." })
  const cut = (heard: string | null) => reduce(s, { kind: "barge_in", session: 1, turn: 1, heard }).lines.at(-1)?.text
  assert.equal(cut("One. …"), "One. …")
  assert.equal(cut(""), "")
  assert.equal(cut(null), "One. Two.")
})
