import assert from "node:assert/strict"
import { test } from "node:test"

import { answersFor, questionsOf } from "./ask-pure.ts"

const raw = { questions: [{ question: " Tea or coffee? ", header: "Drink", multiSelect: false, options: [{ label: "Tea", description: "" }, { label: "Coffee", description: "hot" }] }] }

test("Claude's question becomes the card's, and the answer goes back under Claude's own words", () => {
  const q = questionsOf(raw)!
  assert.equal(q[0]!.question, "Tea or coffee?")
  assert.deepEqual(answersFor(raw, [{ header: "Drink", question: "Tea or coffee?", answer: "Coffee" }]), { " Tea or coffee? ": "Coffee" })
})

test("a question the card cannot draw is null, never a broken card", () => {
  assert.equal(questionsOf({ questions: [{ question: "x", options: [] }] }), null)
  assert.equal(questionsOf(null), null)
  assert.deepEqual(answersFor(null, []), {})
})
