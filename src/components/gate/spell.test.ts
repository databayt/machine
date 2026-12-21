// node --test src/components/gate/spell.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { EMPTY_VOCAB } from "./pure.ts"
import { completeTerm, detectTerms, distance, fixLast, fixWord, knownTerms, wordDiff } from "./spell.ts"
import { setRealWords } from "./spell-fix.ts"
import type { Vocab } from "./types.ts"

const vocab = (dictionary: Record<string, string> = {}): Vocab => ({ ...EMPTY_VOCAB, dictionary })
const known = knownTerms({
  skills: ["deploy", "build", "check", "plan", "watch", "release"],
  agents: ["tech", "video"],
  repos: ["hogwarts", "kun", "mkan", "souq", "shifa"],
  blocks: ["admission", "attendance", "مسؤول"],
  depts: ["sales", "marketing"],
  subs: ["web", "api"],
  team: ["Abdout", "Hoyda"],
  hotwords: ["balqalam"],
  dictionary: { teh: "the", pricng: "pricing" },
})

test("distance counts adjacent transpositions as one edit", () => {
  assert.equal(distance("deploy", "delpoy"), 1)
  assert.equal(distance("hogwrts", "hogwarts"), 1)
  assert.equal(distance("abc", "abc"), 0)
  assert.equal(distance("", "abc"), 3)
})

test("fixWord: hogwrts -> hogwarts (edit), deplyo -> deploy (transposition)", () => {
  assert.deepEqual(fixWord("hogwrts", vocab(), known), { to: "hogwarts", how: "edit" })
  assert.deepEqual(fixWord("deplyo", vocab(), known), { to: "deploy", how: "edit" })
  assert.deepEqual(fixWord("Hogwrts", vocab(), known), { to: "Hogwarts", how: "edit" }, "keeps the capital")
  assert.deepEqual(fixWord("HOGWRTS", vocab(), known), { to: "HOGWARTS", how: "edit" })
})

test("fixWord: the dictionary comes first", () => {
  assert.deepEqual(fixWord("teh", vocab({ teh: "the" }), known), { to: "the", how: "dictionary" })
  assert.deepEqual(fixWord("pricng", vocab({ pricng: "pricing" }), known), { to: "pricing", how: "dictionary" })
})

test("never rewrites a known term: kun, mkan, souq, tech", () => {
  for (const w of ["kun", "mkan", "souq", "shifa", "tech", "web", "Abdout", "balqalam", "KUN"]) assert.equal(fixWord(w, vocab(), known), null, w)
})

test("never fixes under four letters, even next to a known term", () => {
  assert.equal(fixWord("kn", vocab(), known), null)
  assert.equal(fixWord("kum", vocab(), known), null)
  assert.equal(fixWord("wbe", vocab(), known), null)
  assert.equal(fixWord("tec", vocab(), known), null)
})

test("never fixes numbers, words with digits, or things that are not words", () => {
  for (const w of ["2026", "hogw4rts", "v2", "a1b2", "", "@abdout", "src/app", "https://x.io", "a_b"]) assert.equal(fixWord(w, vocab(), known), null, w)
})

test("a plain word one letter off a known one is left alone (substitution under 7 letters, plurals)", () => {
  assert.equal(fixWord("text", vocab(), known), null, "text vs tech is a substitution")
  assert.equal(fixWord("plans", vocab(), known), null, "plural of plan")
  assert.equal(fixWord("builds", vocab(), known), null)
  assert.equal(fixWord("released", vocab(), known), null)
})

test("an ambiguous neighbour is not fixed: the best must be unique", () => {
  const k = knownTerms({ repos: ["abcdexg", "abcdeyg"] })
  assert.equal(fixWord("abcdezg", vocab(), k), null, "two equally near neighbours")
  const one = knownTerms({ repos: ["abcdexg"] })
  assert.deepEqual(fixWord("abcdezg", vocab(), one), { to: "abcdexg", how: "edit" }, "one neighbour is enough")
})

test("Arabic folding: a variant spelling of a known term is fixed (fold), a known term's own folds are untouched", () => {
  assert.deepEqual(fixWord("مسوول", vocab(), known), { to: "مسؤول", how: "fold" })
  assert.equal(fixWord("مسؤول", vocab(), known), null)
  // Alef forms and taa marbuta fold in `known` itself.
  const k = knownTerms({ blocks: ["أرشيف", "مدرسة"] })
  assert.equal(fixWord("ارشيف", vocab(), k), null, "folds to a known term: nothing to fix")
  assert.equal(fixWord("مدرسه", vocab(), k), null)
  const lat = knownTerms({ repos: ["cafe"] })
  assert.deepEqual(fixWord("café", vocab(), lat), { to: "cafe", how: "fold" })
})

test("Arabic: edit distance works on folded letters", () => {
  const k = knownTerms({ blocks: ["الحضور", "الاختبارات"] })
  assert.deepEqual(fixWord("الاختبرات", vocab(), k)?.how, "edit")
})

test("fixLast fixes the word before a typed space and moves the caret", () => {
  const text = "ship hogwrts "
  const r = fixLast(text, text.length, vocab(), known)!
  assert.equal(r.text, "ship hogwarts ")
  assert.equal(r.caret, r.text.length)
  assert.deepEqual(r.fix, { from: "hogwrts", to: "hogwarts", start: 5, end: 13, how: "edit" })
})

test("fixLast works mid-text and after punctuation", () => {
  const t1 = "deplyo, then check"
  const r1 = fixLast(t1, 7, vocab(), known)!
  assert.equal(r1.text, "deploy, then check")
  assert.equal(r1.caret, 7)
  const t2 = "ok hogwrts. "
  assert.equal(fixLast(t2, t2.length, vocab(), known)!.text, "ok hogwarts. ")
})

test("fixLast does nothing while a word is still being typed", () => {
  assert.equal(fixLast("hogwrts", 7, vocab(), known), null)
  assert.equal(fixLast("", 0, vocab(), known), null)
})

test("fixLast leaves paths, URLs, handles, file names and hyphenated words alone", () => {
  for (const t of ["see src/hogwrts ", "open https://x.io/hogwrts ", "ping @hogwrts ", "edit hogwrts.ts ", "the hogwrts-api ", "x_hogwrts ", "v2 deplyo2 "]) {
    assert.equal(fixLast(t, t.length, vocab(), known), null, t)
  }
})

test("a rejected pair is not applied again", () => {
  const t = "ship hogwrts "
  assert.ok(fixLast(t, t.length, vocab(), known))
  assert.equal(fixLast(t, t.length, vocab(), known, new Set(["hogwrts→hogwarts"])), null)
  assert.equal(fixLast("Hogwrts ", 8, vocab(), known, new Set(["hogwrts→hogwarts"])), null, "case-insensitive")
  assert.ok(fixLast(t, t.length, vocab(), known, new Set(["other→pair"])))
})

test("fixLast uses the dictionary and respects its case", () => {
  const r = fixLast("Teh plan ", 4, vocab({ teh: "the" }), known)!
  assert.equal(r.text, "The plan ")
})

test("completeTerm: three letters or more, shortest then alphabetical", () => {
  assert.equal(completeTerm("ho", known), null)
  assert.deepEqual(completeTerm("hog", known), { term: "hogwarts", tail: "warts" })
  assert.deepEqual(completeTerm("DEP", known), { term: "deploy", tail: "loy" })
  assert.equal(completeTerm("hogwarts", known), null, "already complete")
  assert.equal(completeTerm("zzz", known), null)
  const k = knownTerms({ skills: ["release", "relate", "rel8"], blocks: ["relays"] })
  assert.equal(completeTerm("rel", k)!.term, "relate", "6 letters, alphabetical before relays and release")
  assert.equal(completeTerm("hog1", known), null)
})

test("detectTerms finds repos, blocks, skills, subs, departments with spans", () => {
  const text = "deploy hogwarts admission to the web"
  const got = detectTerms(text, { repos: ["hogwarts", "kun"], blocks: ["admission"], skills: ["deploy"], subs: ["web"], depts: ["sales"] })
  assert.deepEqual(got.map((d) => [d.term, d.kind]), [["deploy", "skill"], ["hogwarts", "repo"], ["admission", "block"], ["web", "sub"]])
  for (const d of got) assert.equal(text.slice(d.start, d.end).toLowerCase(), d.term)
})

test("detectTerms: multi-word, Arabic folding, claims once, ignores partial words", () => {
  assert.deepEqual(detectTerms("إنتاج فيديو الآن", { skills: ["فيديو"] }).map((d) => d.term), ["فيديو"])
  assert.deepEqual(detectTerms("new film plan", { skills: ["film plan"] }).map((d) => d.term), ["film plan"])
  assert.deepEqual(detectTerms("the kun repo", { repos: ["kun"], blocks: ["kun"] }).map((d) => d.kind), ["repo"], "one claim per span")
  assert.deepEqual(detectTerms("kunfu hogwartsy", { repos: ["kun", "hogwarts"] }), [])
  assert.deepEqual(detectTerms("", { repos: ["kun"] }), [])
})

test("wordDiff pairs the changed words", () => {
  assert.deepEqual(wordDiff("deploy hog warts today", "deploy hogwarts today"), [{ heard: "hog warts", sent: "hogwarts" }])
  assert.deepEqual(wordDiff("fix the cone block", "fix the kun block"), [{ heard: "cone", sent: "kun" }])
  assert.deepEqual(wordDiff("a b c", "a b c"), [])
  assert.deepEqual(wordDiff("one two three", "one two three four"), [], "an insertion teaches nothing")
  assert.deepEqual(wordDiff("one two", "one"), [])
  assert.deepEqual(wordDiff("send mail to ali", "send mail to Ali."), [], "case and punctuation are not edits")
  assert.deepEqual(
    wordDiff("open the kone and the hog wart", "open the kun and the hogwarts"),
    [{ heard: "kone", sent: "kun" }, { heard: "hog wart", sent: "hogwarts" }],
  )
})

test("wordDiff on Arabic", () => {
  assert.deepEqual(wordDiff("افتح هوقورتس الان", "افتح هوغورتس الان"), [{ heard: "هوقورتس", sent: "هوغورتس" }])
})

test("an everyday skill word is never an edit target: chart stays chart", () => {
  const known = knownTerms({ skills: ["chat", "check"], repos: ["hogwarts"] })
  assert.equal(fixWord("chart", EMPTY_VOCAB, known), null)
  assert.equal(fixWord("hogwrts", EMPTY_VOCAB, known)?.to, "hogwarts")
})

test("fixWord: a word spelled right is never changed, whatever was learned", () => {
  const terms = knownTerms({ team: ["Mazin"], hotwords: ["private", "design"], dictionary: { reads: "ready" } })
  assert.equal(fixWord("main", vocab(), terms)?.to, "Mazin")
  setRealWords(["main", "reads", "privacy"])
  for (const w of ["main", "Main", "reads", "privacy"]) assert.equal(fixWord(w, vocab({ reads: "ready" }), terms), null, w)
  assert.equal(fixWord("desgin", vocab(), terms)?.to, "design")
  setRealWords([])
})
