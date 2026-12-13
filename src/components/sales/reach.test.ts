// node --test src/components/sales/reach.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { DECK_URL, emailFrom, fillMessage, messageParts } from "./reach.ts"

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
