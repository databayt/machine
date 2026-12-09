// node --test src/components/chat/wizard.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import type { AskQuestion } from "./ask-pure.ts"
import { answerOf, collect, direct, initState, isAnswered, keyAction, onReview, reduce, tabCount, tabDelta, type WAction, type WState } from "./wizard-pure.ts"

const opt = (label: string) => ({ label, description: `${label} desc` })
const single: AskQuestion = { question: "Who is it for?", header: "Audience", multiSelect: false, options: [opt("Owners"), opt("Teachers"), opt("Parents")] }
const multi: AskQuestion = { question: "Which platforms?", header: "Platforms", multiSelect: true, options: [opt("Facebook"), opt("TikTok"), opt("YouTube")] }
const run = (s: WState, ...a: WAction[]) => a.reduce(reduce, s)

test("one single-select question submits as soon as an option is chosen", () => {
  const s = initState([single])
  assert.ok(direct(s.questions) && tabCount(s) === 1)
  const r = run(s, { type: "move", delta: 1 }, { type: "enter" })
  assert.equal(r.done, "submit")
  assert.deepEqual(collect(r), [{ header: "Audience", question: "Who is it for?", answer: "Teachers" }])
})

test("digits choose, and the rows after the options are Type something and Chat about this", () => {
  const s = initState([single])
  assert.equal(run(s, { type: "digit", n: 3 }).done, "submit")
  // 4 = Type something: opens the input; 5 = Chat about this: closes the wizard.
  const t = run(s, { type: "digit", n: 4 })
  assert.ok(t.typing && !t.done)
  assert.equal(run(s, { type: "digit", n: 5 }).done, "chat")
  assert.equal(run(s, { type: "digit", n: 6 }), s)
  assert.equal(run(s, { type: "move", delta: -1 }, { type: "move", delta: -1 }, { type: "enter" }).cursor, 3)
})

test("typing: the text is the answer; empty text closes the input", () => {
  const s = run(initState([single]), { type: "digit", n: 4 }, { type: "type", text: "Investors" })
  assert.equal(run(s, { type: "enter" }).done, "submit")
  assert.equal(collect(run(s, { type: "enter" }))[0]!.answer, "Investors")
  const empty = run(initState([single]), { type: "digit", n: 4 }, { type: "enter" })
  assert.ok(!empty.typing && !empty.done)
  // Typing outside the input does nothing; Esc closes the input first, then cancels.
  assert.equal(reduce(initState([single]), { type: "type", text: "x" }).typed[0], "")
  const open = run(initState([single]), { type: "digit", n: 4 })
  assert.ok(!reduce(open, { type: "esc" }).typing && !reduce(open, { type: "esc" }).done)
  assert.equal(run(open, { type: "esc" }, { type: "esc" }).done, "cancel")
})

test("several questions: pick, move on, the review comes last and Submit sends the answers", () => {
  let s = initState([single, multi])
  assert.equal(tabCount(s), 3)
  s = run(s, { type: "digit", n: 1 })
  assert.equal(s.tab, 1)
  assert.equal(s.done, null)
  s = run(s, { type: "space" }, { type: "move", delta: 2 }, { type: "space" })
  assert.equal(answerOf(s, 1), "Facebook, YouTube")
  s = run(s, { type: "enter" })
  assert.ok(onReview(s))
  assert.equal(s.cursor, 0)
  const done = run(s, { type: "enter" })
  assert.equal(done.done, "submit")
  assert.deepEqual(collect(done).map((a) => a.answer), ["Owners", "Facebook, YouTube"])
})

test("multi-select: Space toggles, Enter on an option goes on, digits toggle too, typed text joins", () => {
  let s = initState([multi])
  assert.ok(!direct(s.questions) && tabCount(s) === 2)
  s = run(s, { type: "digit", n: 2 }, { type: "digit", n: 2 })
  assert.equal(answerOf(s, 0), null, "ticked twice is off again")
  s = run(s, { type: "digit", n: 2 }, { type: "digit", n: 4 }, { type: "type", text: "Snapchat" }, { type: "enter" })
  assert.ok(onReview(s))
  assert.equal(answerOf(s, 0), "TikTok, Snapchat")
})

test("review: Cancel and Esc decline; Submit with nothing answered stays", () => {
  const two = initState([single, multi])
  const review = run(two, { type: "goto", tab: 2 })
  assert.ok(onReview(review))
  assert.equal(run(review, { type: "enter" }).done, null, "nothing to submit")
  assert.equal(run(review, { type: "digit", n: 2 }).done, "cancel")
  assert.equal(run(review, { type: "move", delta: 1 }, { type: "enter" }).done, "cancel")
  assert.equal(run(two, { type: "esc" }).done, "cancel")
  const answered = run(two, { type: "digit", n: 2 }, { type: "goto", tab: 2 })
  assert.equal(run(answered, { type: "digit", n: 1 }).done, "submit")
  assert.ok(isAnswered(answered, 0) && !isAnswered(answered, 1))
})

test("Chat about this closes the wizard from any question; finished states ignore input", () => {
  const s = initState([single, multi])
  assert.equal(run(s, { type: "row", row: 4 }).done, "chat")
  const over = run(s, { type: "esc" })
  assert.equal(reduce(over, { type: "digit", n: 1 }), over)
})

test("Tab and the arrows switch questions (mirrored in Arabic) and wrap", () => {
  const s = initState([single, multi])
  assert.equal(run(s, { type: "tab", delta: 1 }).tab, 1)
  assert.equal(run(s, { type: "tab", delta: -1 }).tab, 2)
  assert.equal(reduce(initState([single]), { type: "tab", delta: 1 }).tab, 0)
  assert.equal(tabDelta("ArrowRight", false), 1)
  assert.equal(tabDelta("ArrowRight", true), -1)
  assert.equal(tabDelta("ArrowLeft", true), 1)
  assert.equal(tabDelta("x", false), 0)
})

test("a question's key and an option's value come back with the answer; typed text is flagged", () => {
  const keyed: AskQuestion = { key: "look", question: "Which look?", header: "Look", multiSelect: false, options: [{ label: "Real screens + 3D", description: "", value: "mixed" }, { label: "Real screens", description: "", value: "captures" }] }
  const picked = run(initState([keyed]), { type: "digit", n: 2 })
  assert.deepEqual(collect(picked), [{ header: "Look", question: "Which look?", answer: "Real screens", key: "look", value: "captures" }])
  const typed = run(initState([keyed]), { type: "digit", n: 3 }, { type: "type", text: "make it darker" }, { type: "enter" })
  assert.deepEqual(collect(typed), [{ header: "Look", question: "Which look?", answer: "make it darker", key: "look", typed: true }])
  // a question without a key or values collects exactly as before
  assert.deepEqual(collect(run(initState([single]), { type: "digit", n: 1 })), [{ header: "Audience", question: "Who is it for?", answer: "Owners" }])
})

test("the first highlight can open on Chat about this", () => {
  assert.equal(initState([single], "chat").cursor, 4)
  assert.equal(run(initState([single], "chat"), { type: "enter" }).done, "chat")
  assert.equal(initState([single]).cursor, 0)
})

test("question card: select never advances, Next needs an answer, Submit is the last Next", () => {
  const s = initState([single, multi])
  const picked = run(s, { type: "select", option: 1 })
  assert.equal(picked.tab, 0)
  assert.equal(run(s, { type: "next" }).tab, 0)
  assert.equal(run(picked, { type: "next" }).tab, 1)
  // Submit on the last question: nothing answered anywhere stays; any answer sends.
  assert.equal(run(s, { type: "step", delta: 1 }, { type: "next" }).done, null)
  const sent = run(picked, { type: "next" }, { type: "select", option: 0 }, { type: "select", option: 2 }, { type: "next" })
  assert.equal(sent.done, "submit")
  assert.deepEqual(collect(sent).map((a) => a.answer), ["Teachers", "Facebook, YouTube"])
  // A skipped first question is fine when the last one is answered.
  assert.equal(collect(run(s, { type: "step", delta: 1 }, { type: "select", option: 1 }, { type: "next" })).length, 1)
})

test("question card: a pick and typed text replace each other (single), chevrons clamp", () => {
  const s = run(initState([single]), { type: "select", option: 0 }, { type: "text", text: "Investors" })
  assert.equal(s.picks[0], null)
  assert.equal(collect(s)[0]!.answer, "Investors")
  const back = run(s, { type: "select", option: 2 })
  assert.equal(back.typed[0], "")
  assert.equal(collect(back)[0]!.answer, "Parents")
  assert.equal(run(initState([single, multi]), { type: "step", delta: -1 }).tab, 0)
  assert.equal(run(initState([single, multi]), { type: "step", delta: 1 }, { type: "step", delta: 1 }).tab, 1)
  // Multi-select keeps its ticks when text is typed.
  const m = run(initState([multi]), { type: "select", option: 0 }, { type: "text", text: "Snap" })
  assert.equal(collect(m)[0]!.answer, "Facebook, Snap")
})

test("the card's keys: digits pick, Enter is next, Esc is the close, arrows switch, typing keeps digits", () => {
  const o = { typing: false, total: 2, isAr: false, options: 3 }
  assert.deepEqual(keyAction("2", o), { type: "select", option: 1 })
  assert.equal(keyAction("4", o), null)
  assert.equal(keyAction("0", o), null)
  assert.deepEqual(keyAction("Enter", o), { type: "next" })
  assert.deepEqual(keyAction("Escape", o), { type: "esc" })
  assert.deepEqual(keyAction("ArrowRight", o), { type: "step", delta: 1 })
  assert.deepEqual(keyAction("ArrowRight", { ...o, isAr: true }), { type: "step", delta: -1 })
  assert.equal(keyAction("ArrowRight", { ...o, total: 1 }), null)
  const t = { ...o, typing: true }
  assert.equal(keyAction("1", t), null)
  assert.equal(keyAction("ArrowLeft", t), null)
  assert.deepEqual(keyAction("Enter", t), { type: "next" })
  assert.deepEqual(keyAction("Escape", t), { type: "esc" })
})
