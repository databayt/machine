// node --test src/components/sales/reach.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { DECK_URL, emailFrom, fillMessage, messageParts, needsOpening } from "./reach.ts"

test("the blanks are filled as the sender fills them, every time they appear", () => {
  assert.equal(fillMessage("{school}: {video}\n\n{school} {deck}", { school: "A", video: "https://x/v.mp4" }), `A: https://x/v.mp4\n\nA ${DECK_URL}`)
})

test("a blank with no value stays as written", () => {
  assert.equal(fillMessage("to {school}, {name}", {}), "to {school}, {name}")
})

test("links and unfilled blanks are their own parts, and the parts are the text", () => {
  const text = "see https://x/v.mp4\nfor {school}"
  const parts = messageParts(text)
  assert.deepEqual(parts.map((p) => p.kind), ["text", "link", "text", "blank"])
  assert.equal(parts.map((p) => p.text).join(""), text)
})

test("an email is from the brand in its own language", () => {
  assert.equal(emailFrom("en"), "Databayt · Balqalam <sales@databayt.org>")
  assert.equal(emailFrom("ar"), "Databayt · بالقلم <sales@databayt.org>")
})

const BODY = "Hello {school}\n\n{line}\n\nWe help. {price} Shall we talk?"

test("a written line and a price stand in their blanks", () => {
  assert.equal(fillMessage(BODY, { school: "A", line: "  Nice library. ", price: "10 SAR per student a year." }), "Hello A\n\nNice library.\n\nWe help. 10 SAR per student a year. Shall we talk?")
})

test("an empty line leaves no gap, and an empty price goes with the space after it", () => {
  assert.equal(fillMessage(BODY, { school: "A", line: "", price: "" }), "Hello A\n\nWe help. Shall we talk?")
  assert.equal(fillMessage("a {line} b", { line: "" }), "a  b")
  assert.equal(fillMessage("{line}\ntext\n\nend", { line: "" }), "text\n\nend")
})

test("an empty price at the end of a line takes no line break with it", () => {
  assert.equal(fillMessage("Cost: {price}\nNext", { price: "" }), "Cost: \nNext")
})

test("a price or line not loaded yet stays a blank, drawn as one and not as text", () => {
  const out = fillMessage(BODY, { school: "A" })
  assert.equal(out, BODY.replace("{school}", "A"))
  assert.deepEqual(messageParts(out).filter((p) => p.kind === "blank").map((p) => p.text), ["{line}", "{price}"])
})

test("a value is never read as a template or a replacement pattern", () => {
  assert.equal(fillMessage("{line} {price}", { line: "{price} $&", price: "$6.40" }), "{price} $& $6.40")
})

test("only a message with a price or a line needs kun's answer", () => {
  assert.equal(needsOpening("", "to {school}"), false)
  assert.equal(needsOpening("", "x {price}"), true)
  assert.equal(needsOpening("{line}", ""), true)
})
