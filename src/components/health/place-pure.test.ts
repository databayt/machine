// node --test src/components/health/place-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { placeOf } from "./place-pure.ts"

test("a page comes back with its detail, a chat with its session", () => {
  assert.equal(placeOf("/en/notes", "?f=a%2Fb.md"), "/en/notes/?f=a%2Fb.md")
  assert.equal(placeOf("/ar/", "s=abc&title=Hi"), "/ar/?s=abc&title=Hi")
  assert.equal(placeOf("/en/", ""), "/en/")
})

test("nothing starts again: no prompt, no task, no call, no terminal", () => {
  assert.equal(placeOf("/en/", "?prompt=do+it&task=x%231"), "/en/")
  assert.equal(placeOf("/en/", "?s=abc&prompt=do+it"), "/en/?s=abc")
  assert.equal(placeOf("/ar/meeting/", "?uid=1&t=Plan"), "/ar/meeting/")
  assert.equal(placeOf("/en/terminal/", "?lane=claude"), "/en/terminal/")
})
