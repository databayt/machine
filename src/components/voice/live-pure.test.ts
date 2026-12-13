// node --test src/components/voice/live-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { agree, draftLang, draftOf, draftText, secondsOf, tailSamples } from "./live-pure.ts"

const f = (...n: number[]) => Float32Array.from(n)

test("tailSamples takes the end across chunk boundaries", () => {
  const out = tailSamples([f(1, 2, 3), f(4, 5), f(6, 7, 8)], 4, 2) // 8 samples
  assert.deepEqual([...out], [1, 2, 3, 4, 5, 6, 7, 8])
  assert.deepEqual([...tailSamples([f(1, 2, 3), f(4, 5), f(6, 7, 8)], 2, 2)], [5, 6, 7, 8])
  assert.deepEqual([...tailSamples([f(1, 2, 3), f(4, 5)], 1, 3)], [3, 4, 5])
})

test("tailSamples of nothing is empty", () => {
  assert.equal(tailSamples([], 16000, 20).length, 0)
  assert.equal(tailSamples([f(1)], 16000, 0).length, 0)
})

test("secondsOf and draftOf", () => {
  assert.equal(secondsOf([f(1, 2), f(3, 4)], 2), 2)
  assert.equal(draftOf("  hello "), "hello")
  assert.equal(draftOf("   "), null)
  assert.equal(draftOf(null), null)
})

test("agree commits only what two partials share", () => {
  let r = agree("", "open the door", "")
  assert.deepEqual(r, { committed: "", tail: "open the door" })
  r = agree("open the door", "open the doors please", r.committed)
  assert.deepEqual(r, { committed: "open the", tail: "doors please" })
  r = agree("open the doors please", "open the door please now", r.committed)
  assert.equal(r.committed, "open the")
  assert.equal(draftText(r.committed, r.tail), "open the door please now")
})

test("agree never rewrites committed words", () => {
  const r = agree("one two three", "uno two three four", "one two")
  assert.equal(r.committed.startsWith("one two"), true)
  assert.equal(draftText(r.committed, r.tail).startsWith("one two"), true)
})

test("agree works in Arabic and ignores punctuation and case", () => {
  let r = agree("", "افتح الباب الآن", "")
  r = agree("افتح الباب الآن", "افتح، الباب الآن من فضلك", r.committed)
  assert.equal(r.committed, "افتح، الباب الآن")
  assert.equal(r.tail, "من فضلك")
  assert.deepEqual(agree("Hello World", "hello world again", ""), { committed: "hello world", tail: "again" })
})

test("agree follows a window that scrolled past the committed start", () => {
  // committed spans words a..e; the 20 s window now starts at c
  let r = agree("c d e f g", "c d e f g h", "a b c d e")
  assert.deepEqual(r, { committed: "a b c d e f g", tail: "h" })
  // window scrolled again: starts at f, committed is a..g
  r = agree("f g h i", "f g h i j", r.committed)
  assert.deepEqual(r, { committed: "a b c d e f g h i", tail: "j" })
  // no overlap at all (long pause): all of it is new
  r = agree("x y", "x y z", "a b")
  assert.deepEqual(r, { committed: "a b x y", tail: "z" })
})

test("agree tolerates one garbled leading word at the window edge", () => {
  const r = agree("cc d e f", "cc d e f g", "a b c d e")
  assert.equal(r.committed, "a b c d e f")
  assert.equal(r.tail, "g")
})

test("drafts trust a detected language only after two seconds, and never a third one", () => {
  assert.deepEqual(draftLang("ar", 0.8, "en"), { lock: null, show: true })
  assert.deepEqual(draftLang("ar", 2.4, "en"), { lock: "ar", show: true })
  assert.deepEqual(draftLang("fa", 0.8, "en"), { lock: null, show: false })
  assert.deepEqual(draftLang("fa", 2.3, "ar"), { lock: "ar", show: false })
  assert.deepEqual(draftLang("ur", 3, "en"), { lock: "en", show: false })
})
