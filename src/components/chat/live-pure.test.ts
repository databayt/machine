// node --test src/components/chat/live-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { EMPTY_VOCAB } from "../gate/pure.ts"
import { knownTerms } from "../gate/spell.ts"
import { editPairs, editsOf, insertedBoundary, lastWord, liveFix, mergeSpans, pairKey, polishDictation, segments, undoFix } from "./live-pure.ts"

const vocab = { ...EMPTY_VOCAB, dictionary: { pricng: "pricing" } }
const known = knownTerms({ skills: ["deploy"], repos: ["hogwarts", "kun"], blocks: ["admission"] })

test("insertedBoundary: one typed non-letter, nothing else", () => {
  assert.equal(insertedBoundary("hogwrts", "hogwrts ", 8), true)
  assert.equal(insertedBoundary("hogwrts", "hogwrts,", 8), true)
  assert.equal(insertedBoundary("hogwrts", "hogwrtsa", 8), false)
  assert.equal(insertedBoundary("a b", "a  b", 2), true)
  assert.equal(insertedBoundary("hogwrts", "hog wrts", 4), true, "a boundary in the middle")
  assert.equal(insertedBoundary("abc", "abcdef", 6), false, "a paste is not a keystroke")
})

test("liveFix fixes the word just finished and only then", () => {
  const r = liveFix("open hogwrts", "open hogwrts ", 13, vocab, known, new Set())
  assert.ok(r)
  assert.equal(r.text, "open hogwarts ")
  assert.equal(r.caret, 14)
  assert.deepEqual(r.applied && [r.applied.from, r.applied.to], ["hogwrts", "hogwarts"])
  assert.equal(liveFix("open hogwrt", "open hogwrts", 12, vocab, known, new Set()), null, "no boundary typed")
  assert.equal(liveFix("open hogwarts", "open hogwarts ", 14, vocab, known, new Set()), null, "known word")
})

test("a rejected pair is not fixed again", () => {
  const rejected = new Set([pairKey("hogwrts", "hogwarts")])
  assert.equal(liveFix("hogwrts", "hogwrts ", 8, vocab, known, rejected), null)
})

test("undoFix restores the original word with the delimiter kept", () => {
  const r = liveFix("go hogwrts", "go hogwrts ", 11, vocab, known, new Set())!
  const back = undoFix(r.text, r.caret, r.applied)
  assert.ok(back)
  assert.equal(back.text, "go hogwrts ")
  assert.equal(back.caret, 11)
  assert.deepEqual([back.from, back.to], ["hogwrts", "hogwarts"])
})

test("undoFix only while the text and caret are where the fix left them", () => {
  const r = liveFix("go hogwrts", "go hogwrts ", 11, vocab, known, new Set())!
  assert.equal(undoFix(r.text + "x", r.caret + 1, r.applied), null)
  assert.equal(undoFix(r.text, r.caret - 1, r.applied), null)
  assert.equal(undoFix(r.text, r.caret, null), null)
})

test("mergeSpans sorts and joins overlaps", () => {
  assert.deepEqual(mergeSpans([[5, 9]], [[0, 3], [8, 12]]), [[0, 3], [5, 12]])
  assert.deepEqual(mergeSpans([], []), [])
  assert.deepEqual(mergeSpans([[2, 2]], [[1, 3]]), [[1, 3]])
})

test("segments marks underline and flash on the right pieces", () => {
  const s = segments("open hogwarts now", [[5, 13]], [5, 13])
  assert.deepEqual(s.map((x) => [x.text, x.line, x.flash]), [["open ", false, false], ["hogwarts", true, true], [" now", false, false]])
  assert.deepEqual(segments("abc", [], null).map((x) => x.text), ["abc"])
  const o = segments("abcdef", [[0, 4]], [2, 6])
  assert.deepEqual(o.map((x) => [x.text, x.line, x.flash]), [["ab", true, false], ["cd", true, true], ["ef", false, true]])
})

test("lastWord", () => {
  assert.equal(lastWord("open hogwa"), "hogwa")
  assert.equal(lastWord("open "), "")
  assert.equal(lastWord("افتح مدرسه"), "مدرسه")
})

test("polishDictation: the dictionary, then the known terms", () => {
  assert.equal(polishDictation("fix pricng for hogwrts", vocab, known), "fix pricing for hogwarts")
  assert.equal(polishDictation("hogwarts kun", vocab, known), "hogwarts kun")
})

test("editPairs keeps short changes, at most five", () => {
  const pairs = Array.from({ length: 8 }, (_, i) => ({ heard: `h${i}`, sent: `s${i}` }))
  assert.equal(editPairs(pairs).length, 5)
  assert.deepEqual(editPairs([{ heard: "a b c d", sent: "x" }, { heard: "", sent: "x" }, { heard: "kuhn", sent: "kun" }]), [{ heard: "kuhn", sent: "kun" }])
})

test("editsOf: a corrected word is a pair; a new sentence is nothing", () => {
  assert.deepEqual(editsOf("open the hog warts block", "open the hogwarts block"), [{ heard: "hog warts", sent: "hogwarts" }])
  assert.deepEqual(editsOf("fix the kuhn deploy now", "fix the kun deploy now"), [{ heard: "kuhn", sent: "kun" }])
  assert.deepEqual(editsOf("fix the login", "write the pricing email"), [])
  assert.deepEqual(editsOf("same text", "same text"), [])
})
