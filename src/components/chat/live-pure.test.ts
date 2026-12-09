// node --test src/components/chat/live-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { EMPTY_VOCAB } from "../gate/pure.ts"
import { knownTerms } from "../gate/spell.ts"
import { applySpell, editPairs, editsOf, insertedBoundary, lastWord, liveFix, mergeSpans, pairKey, polishDictation, segments, spellTarget, undoFix } from "./live-pure.ts"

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

test("spellTarget: the word before a typed boundary, unless it is not ordinary prose", () => {
  const t = (prev: string, next: string) => spellTarget(prev, next, next.length, vocab, known)
  assert.deepEqual(t("open teh", "open teh "), { word: "teh", start: 5, end: 8 })
  assert.deepEqual(t("Teh", "Teh,"), { word: "Teh", start: 0, end: 3 })
  assert.equal(t("open teh", "open tehx"), null, "no boundary")
  assert.equal(t("see ~/teh", "see ~/teh "), null, "path")
  assert.equal(t("see src/teh", "see src/teh "), null, "path")
  assert.equal(t("see teh.com", "see teh.com "), null, "link")
  assert.equal(t("ask @teh", "ask @teh "), null, "tag")
  assert.equal(t("v2teh", "v2teh "), null, "digit")
  assert.equal(t("run `teh", "run `teh "), null, "open code span")
  assert.equal(t("ask Teh", "ask Teh "), null, "a capitalised word mid-sentence is a name")
  assert.deepEqual(t("Done. Teh", "Done. Teh "), { word: "Teh", start: 6, end: 9 })
  assert.equal(t("open kun", "open kun "), null, "known term")
  assert.equal(t("fix pricng", "fix pricng "), null, "gate vocab handles it")
  assert.equal(t("an ok", "an ok "), null, "two letters")
  assert.equal(t("use API", "use API "), null, "mid-sentence capital")
  assert.deepEqual(t("API", "API "), { word: "API", start: 0, end: 3 }, "all caps is Rust's call")
  assert.equal(t("مرحبا", "مرحبا "), null, "Arabic")
  assert.equal(t("it doesn", "it doesn'"), null, "an apostrophe is the boundary")
  assert.equal(t("it doesn", "it doesn\u2019"), null, "a curly apostrophe is the boundary")
  assert.equal(t("it doesn't", "it doesn't "), null, "doesn't")
  assert.equal(t("it isn't", "it isn't "), null, "isn't")
  assert.equal(t("it's", "it's "), null, "it's")
  assert.equal(t("it\u2019s", "it\u2019s "), null, "a curly it's")
  assert.equal(t("they're", "they're "), null, "the part after the apostrophe")
  assert.deepEqual(t("we'd teh", "we'd teh "), { word: "teh", start: 5, end: 8 }, "a later word is still checked")
})

test("applySpell: only while the word is where it was, and never a rejected pair", () => {
  const target = { word: "teh", start: 5, end: 8 }
  const r = applySpell("open teh ", 9, target, "the", new Set())
  assert.ok(r)
  assert.equal(r.text, "open the ")
  assert.equal(r.caret, 9)
  assert.deepEqual([r.applied.from, r.applied.to, r.applied.start, r.applied.end], ["teh", "the", 5, 8])
  assert.equal(undoFix(r.text, r.caret, r.applied)?.text, "open teh ", "Backspace takes it back")
  assert.equal(applySpell("open the ", 9, target, "the", new Set()), null, "already fixed")
  assert.equal(applySpell("open xeh ", 9, target, "the", new Set()), null, "text moved on")
  assert.equal(applySpell("open teh ", 9, target, "the", new Set([pairKey("teh", "the")])), null, "rejected")
  const longer = applySpell("a recieve ", 10, { word: "recieve", start: 2, end: 9 }, "receive", new Set())
  assert.equal(longer?.text, "a receive ")
  const growing = applySpell("a definatly ", 12, { word: "definatly", start: 2, end: 11 }, "definitely", new Set())
  assert.equal(growing?.caret, 13, "the caret moves with the longer word")
  assert.equal(applySpell("a teh b", 1, { word: "teh", start: 2, end: 5 }, "tehh", new Set())?.caret, 1, "a caret before the word stays")
})
