// node --test src/components/intent/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { REF_HEAD } from "../chat/attach.ts"
import { MAX_CHARS, SKIP_AFTER_WORDS, applyOption, hasArabic, hintLabel, cleanOptions, livePicks, moveHighlight, shouldSkipFree, withPick, worthReading } from "./pure.ts"

test("the label follows the typed letters, whatever the screen is", () => {
  const label = { en: "where it goes (repo, page or file)", ar: "مكانه (المستودع أو الصفحة أو الملف)" }
  assert.equal(hintLabel("أضف زر", label), label.ar)
  assert.equal(hintLabel("add a button", label), label.en)
  assert.equal(hintLabel("add a زر", label), label.ar)
  assert.ok(hasArabic("زر") && !hasArabic("button"))
})

test("worth reading: three words in English, two in Arabic", () => {
  assert.deepEqual(worthReading("add a button"), { body: "add a button", attachments: [] })
  assert.deepEqual(worthReading("أضف زر"), { body: "أضف زر", attachments: [] })
  assert.equal(worthReading("add button"), null)
  assert.equal(worthReading("أضف"), null)
  assert.equal(worthReading(""), null)
  assert.equal(worthReading("   "), null)
})

test("worth reading: a command, a filled formula and a long text are not read", () => {
  assert.equal(worthReading("/fix the login page now"), null)
  assert.equal(worthReading("  /fix the login page now"), null)
  assert.equal(worthReading("## Task\nadd a button to the page"), null)
  assert.equal(worthReading("## المهمة\nأضف زر"), null)
  assert.equal(worthReading(`add a button ${"x ".repeat(MAX_CHARS)}`), null)
  const edge = `add a button ${"x".repeat(MAX_CHARS - 13)}`
  assert.equal(edge.length, MAX_CHARS)
  assert.ok(worthReading(edge))
  assert.equal(worthReading(`${edge}y`), null)
})

test("worth reading: the references block is split off, its rows are the attachments", () => {
  const w = worthReading(`add a button\n\n${REF_HEAD}\n- page.tsx — /tmp/page.tsx`)
  assert.equal(w?.body.trim(), "add a button")
  assert.deepEqual(w?.attachments, ["page.tsx"])
  // the block does not count as words: two words and a block are still too short
  assert.equal(worthReading(`add button\n\n${REF_HEAD}\n- a.tsx — /tmp/a.tsx`), null)
})

test("applyOption: the text, one space, the words", () => {
  assert.equal(applyOption("add a button", { insert: "in hogwarts", replace: 0 }), "add a button in hogwarts")
  assert.equal(applyOption("add a button ", { insert: "in hogwarts", replace: 0 }), "add a button in hogwarts")
  assert.equal(applyOption("add a button\n", { insert: "in hogwarts", replace: 0 }), "add a button\nin hogwarts")
  assert.equal(applyOption("أضف زر", { insert: "في hogwarts", replace: 0 }), "أضف زر في hogwarts")
})

test("applyOption: the half-typed word is cut first, counted in UTF-16 units", () => {
  assert.equal(applyOption("add a button in hog", { insert: "hogwarts", replace: 3 }), "add a button in hogwarts")
  assert.equal(applyOption("add a button in hog", { insert: "in hogwarts", replace: 6 }), "add a button in hogwarts")
  // an emoji is two units
  assert.equal(applyOption("add 🎬 a", { insert: "a button", replace: 1 }), "add 🎬 a button")
  assert.equal(applyOption("fix 🎬", { insert: "x", replace: 2 }), "fix x")
  // more than the text, or nonsense: the whole text goes, never an error
  assert.equal(applyOption("hog", { insert: "hogwarts", replace: 40 }), "hogwarts")
  assert.equal(applyOption("hog", { insert: "hogwarts", replace: -2 }), "hog hogwarts")
  assert.equal(applyOption("hog", { insert: "hogwarts", replace: Number.NaN }), "hog hogwarts")
})

test("withPick: one pick per slot, the latest wins", () => {
  const a = withPick([], { slot: "where", value: "hogwarts" })
  const b = withPick(a, { slot: "school", value: "Al-Ibda" })
  assert.deepEqual(withPick(b, { slot: "where", value: "mkan" }), [
    { slot: "school", value: "Al-Ibda" },
    { slot: "where", value: "mkan" },
  ])
  assert.deepEqual(a, [{ slot: "where", value: "hogwarts" }], "the old list is not changed")
})

test("livePicks: a pick counts while its words are in the text, and only then", () => {
  const picks = [
    { slot: "where", value: "in hogwarts" },
    { slot: "audience", value: "for parents" },
  ]
  assert.deepEqual(livePicks(picks, "add a button in hogwarts for parents"), picks)
  assert.deepEqual(livePicks(picks, "add a button in hogwarts"), [picks[0]])
  assert.deepEqual(livePicks(picks, "add a button in hogwart"), [], "a changed word opens the slot again")
  assert.deepEqual(livePicks(picks, ""), [])
  // words, not letters: "in hogwarts" is not inside "bin hogwartsx"
  assert.deepEqual(livePicks([picks[0]!], "a bin hogwartsx"), [])
  // case, marks and the Arabic article do not hide a pick
  assert.deepEqual(livePicks([{ slot: "where", value: "In HogWarts" }], "add a button in hogwarts"), [{ slot: "where", value: "In HogWarts" }])
  assert.equal(livePicks([{ slot: "where", value: "في المدرسة" }], "أضف زر في المدرسة").length, 1)
  // a value that folds to nothing is never found
  assert.deepEqual(livePicks([{ slot: "x", value: "—" }], "add a button —"), [])
})

test("livePicks: the typed text or the corrected one", () => {
  const p = [{ slot: "where", value: "in hogwarts" }]
  assert.deepEqual(livePicks(p, ["add a button in hogwart", "add a button in hogwarts"]), p)
  assert.deepEqual(livePicks(p, ["add a button", "add a button"]), [])
})

test("a free-text slot is passed over after three more words", () => {
  assert.equal(SKIP_AFTER_WORDS, 3)
  assert.equal(shouldSkipFree("fix the login", "fix the login"), false)
  assert.equal(shouldSkipFree("fix the login", "fix the login it"), false)
  assert.equal(shouldSkipFree("fix the login", "fix the login it shows"), false)
  assert.equal(shouldSkipFree("fix the login", "fix the login it shows an"), true)
  assert.equal(shouldSkipFree("fix the login", "fix the login it shows an error"), true)
  assert.equal(shouldSkipFree("fix the login", "fix the login  it   shows\nan error now"), true)
  assert.equal(shouldSkipFree("أضف زر", "أضف زر في الصفحة الرئيسية"), true)
  // deleting words never passes it over
  assert.equal(shouldSkipFree("fix the login page", "fix"), false)
})

test("the arrows: down enters the rows and stops at the last, up leaves from the first", () => {
  assert.equal(moveHighlight(null, 3, "ArrowDown"), 0)
  assert.equal(moveHighlight(0, 3, "ArrowDown"), 1)
  assert.equal(moveHighlight(2, 3, "ArrowDown"), 2)
  assert.equal(moveHighlight(2, 3, "ArrowUp"), 1)
  assert.equal(moveHighlight(0, 3, "ArrowUp"), null)
  // up with nothing highlighted, and any key with no rows, is the textarea's
  assert.equal(moveHighlight(null, 3, "ArrowUp"), undefined)
  assert.equal(moveHighlight(null, 0, "ArrowDown"), undefined)
  assert.equal(moveHighlight(0, 0, "ArrowUp"), undefined)
  // a highlight past the rows (the list got shorter) counts as none
  assert.equal(moveHighlight(5, 2, "ArrowDown"), 0)
  assert.equal(moveHighlight(5, 2, "ArrowUp"), undefined)
})

test("cleanOptions: a value once, three at most, nothing blank or malformed", () => {
  const o = (value: string, label = value, insert = `in ${value}`) => ({ value, label, insert, replace: 0 })
  assert.deepEqual(cleanOptions([o("a"), o("a"), o("b", " "), o("c", "c", " "), o("d"), o("e"), o("f")]).map((x) => x.value), ["a", "d", "e"])
  assert.deepEqual(cleanOptions([null, { value: 1 }, o("z")] as never).map((x) => x.value), ["z"])
  assert.equal(cleanOptions([{ ...o("a"), replace: Number.NaN }])[0]!.replace, 0)
  assert.deepEqual(cleanOptions([]), [])
})
