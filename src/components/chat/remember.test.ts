// node --test src/components/chat/remember.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { hideBlocks, parseTurn } from "./block-pure.ts"
import { MAX_BODY, parseRemember } from "./remember-pure.ts"

const fact = { title: "Pilot price", slug: "pilot-price", type: "project", body: "**24 SAR a student.** Six thousand minimum." }
const fence = (json: unknown) => "```kun-remember\n" + (typeof json === "string" ? json : JSON.stringify(json)) + "\n```"

test("a valid block gives title, slug, type and body", () => {
  assert.deepEqual(parseRemember(fact), fact)
  assert.deepEqual(parseRemember({ ...fact, title: "  Pilot price ", body: " b " }), { ...fact, title: "Pilot price", body: "b" })
  for (const type of ["project", "reference", "feedback", "user"]) assert.equal(parseRemember({ ...fact, type })?.type, type)
})

test("anything missing or out of rule gives nothing", () => {
  assert.equal(parseRemember(null), null)
  assert.equal(parseRemember("x"), null)
  assert.equal(parseRemember([fact]), null)
  for (const k of ["title", "slug", "type", "body"]) assert.equal(parseRemember({ ...fact, [k]: undefined }), null, k)
  for (const slug of ["Pilot", "pilot_price", "-pilot", "pilot-", "pilot--price", "pilot price", "../x", "ب", ""]) assert.equal(parseRemember({ ...fact, slug }), null, slug)
  assert.equal(parseRemember({ ...fact, type: "secret" }), null)
  assert.equal(parseRemember({ ...fact, title: "  " }), null)
  assert.equal(parseRemember({ ...fact, title: "x".repeat(121) }), null)
  assert.equal(parseRemember({ ...fact, slug: "a".repeat(65) }), null)
  assert.equal(parseRemember({ ...fact, body: 5 }), null)
})

test("the body is capped at 8192 characters", () => {
  assert.ok(parseRemember({ ...fact, body: "x".repeat(MAX_BODY) }))
  assert.equal(parseRemember({ ...fact, body: "x".repeat(MAX_BODY + 1) }), null)
  assert.ok(parseRemember({ ...fact, body: "ب".repeat(MAX_BODY) }))
})

test("a turn's trailing kun-remember block is read; the prose loses it", () => {
  const a = parseTurn(`Noted.\n\n${fence(fact)}\n`)
  assert.equal(a.prose, "Noted.")
  assert.deepEqual(a.remember, fact)
  assert.ok(!a.questions && !a.plan && !a.spec)
})

test("a block that is not last, or whose JSON does not parse, stays in the text", () => {
  const notLast = `${fence(fact)}\n\nOne more thing.`
  const n = parseTurn(notLast)
  assert.equal(n.prose, notLast)
  assert.equal(n.remember, null)
  const bad = "Text\n\n```kun-remember\n{ nope\n```"
  assert.equal(parseTurn(bad).prose, bad)
  assert.equal(parseTurn(bad).remember, null)
})

test("a block that parses but breaks a rule is hidden and proposes nothing", () => {
  const t = parseTurn(`Noted.\n\n${fence({ ...fact, slug: "Bad Slug" })}`)
  assert.equal(t.prose, "Noted.")
  assert.equal(t.remember, null)
})

test("while streaming, the block is hidden from the first fence", () => {
  assert.equal(hideBlocks('Noted.\n\n```kun-remember\n{"title":"Pil'), "Noted.")
})
