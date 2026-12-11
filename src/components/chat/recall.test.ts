// node --test src/components/chat/recall.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { withReferences, fromLink } from "./attach.ts"
import { stripCite, tidyComment, tidyQuote, withCite } from "./cite-pure.ts"
import { IDLE, onEdgeLine, recallStep, userPrompts, type Recall } from "./recall-pure.ts"

// ---- 5. Cite ----

test("a quote goes first as > lines, then the words", () => {
  assert.equal(withCite("what about this?", { quote: "The cache is cold.\nIt warms on the first read.", comment: "" }), "> The cache is cold.\n> It warms on the first read.\n\nwhat about this?")
})

test("the one-line note sits under the quote", () => {
  assert.equal(withCite("why?", { quote: "ship it", comment: "  not\nyet  " }), "> ship it\n↳ not yet\n\nwhy?")
})

test("no quote, no change", () => {
  assert.equal(withCite("hi", null), "hi")
  assert.equal(withCite("hi", { quote: "  \n ", comment: "x" }), "hi")
})

test("a selection is tidied and capped", () => {
  assert.equal(tidyQuote("  a   b \r\n\r\n\r\n c "), "a b\n\nc")
  assert.ok(tidyQuote("x".repeat(5000)).length <= 1501)
  assert.equal(tidyComment("a\n b"), "a b")
})

test("the quote is spent with the send: References still follow it, and strip gives the words back", () => {
  const sent = withReferences(withCite("review", { quote: "q1\nq2", comment: "n" }), [fromLink("example.com/a")!])
  assert.ok(sent.startsWith("> q1\n> q2\n↳ n\n\nreview"))
  assert.deepEqual(userPrompts([{ role: "user", text: sent }]), ["review"])
  assert.equal(stripCite("plain"), "plain")
  assert.equal(stripCite("> only a quote line"), "> only a quote line")
})

// ---- 6. ArrowUp recall ----

const prompts = ["first", "second", "third"]

test("the prompts are the person's words, oldest first, no repeats in a row, no app lines", () => {
  assert.deepEqual(
    userPrompts([
      { role: "user", text: "one" },
      { role: "assistant", text: "answer" },
      { role: "user", text: "/model opus", local: true },
      { role: "user", text: "one" },
      { role: "user", text: "two" },
      { role: "user", text: "  " },
    ]),
    ["one", "two"],
  )
})

test("ArrowUp in an empty box recalls the newest, and goes back", () => {
  let st: Recall = IDLE
  let text = ""
  const press = (k: "ArrowUp" | "ArrowDown") => {
    const r = recallStep(st, k, text, prompts, true)
    if (r) ({ state: st, text } = r)
    return r
  }
  press("ArrowUp")
  assert.equal(text, "third")
  press("ArrowUp")
  assert.equal(text, "second")
  press("ArrowUp")
  press("ArrowUp")
  assert.equal(text, "first")
  press("ArrowDown")
  assert.equal(text, "second")
  press("ArrowDown")
  press("ArrowDown")
  assert.equal(text, "")
  assert.deepEqual(st, IDLE)
})

test("ArrowDown in an empty box, and ArrowUp in a draft, are not the recall's", () => {
  assert.equal(recallStep(IDLE, "ArrowDown", "", prompts, true), null)
  assert.equal(recallStep(IDLE, "ArrowUp", "half a thought", prompts, true), null)
  assert.equal(recallStep(IDLE, "ArrowUp", "", [], true), null)
})

test("editing a recalled prompt makes it a draft", () => {
  const first = recallStep(IDLE, "ArrowUp", "", prompts, true)!
  assert.equal(recallStep(first.state, "ArrowUp", `${first.text} edited`, prompts, true), null)
  assert.equal(recallStep(first.state, "ArrowDown", `${first.text}!`, prompts, true), null)
})

test("a recalled prompt of several lines is walked line by line first", () => {
  const multi = ["a\nb"]
  const first = recallStep(IDLE, "ArrowUp", "", multi, true)!
  assert.equal(first.text, "a\nb")
  assert.equal(recallStep(first.state, "ArrowUp", first.text, multi, onEdgeLine(first.text, 3, "ArrowUp")), null)
  assert.ok(recallStep(first.state, "ArrowUp", first.text, multi, onEdgeLine(first.text, 1, "ArrowUp")))
  assert.equal(onEdgeLine("a\nb", 1, "ArrowDown"), false)
  assert.equal(onEdgeLine("a\nb", 3, "ArrowDown"), true)
})
