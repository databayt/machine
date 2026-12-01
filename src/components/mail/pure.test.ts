import assert from "node:assert/strict"
import { test } from "node:test"

import { copy, MAILBOXES } from "./config.ts"
import { defaultMailbox, errorCode, errorText, replyDraft, replySubject, sizeText, splitAddresses, who, whenShort } from "./pure.ts"

test("sales and business open sales@, everyone else hi@", () => {
  assert.equal(defaultMailbox("sales"), "sales@databayt.org")
  assert.equal(defaultMailbox(" Business "), "sales@databayt.org")
  for (const d of ["support", "tech", "", null, undefined]) assert.equal(defaultMailbox(d), "hi@databayt.org")
  assert.deepEqual(
    MAILBOXES.map((m) => m.address),
    ["hi@databayt.org", "sales@databayt.org"],
  )
})

test("every rust error code has words in both languages", () => {
  const codes = ["bad_password", "unreachable", "not_connected", "bad_address", "too_large", "empty", "rejected", "store", "failed"]
  assert.deepEqual(Object.keys(copy.errors).sort(), [...codes].sort())
  for (const t of Object.values(copy.errors)) {
    assert.ok(t.en.trim())
    assert.match(t.ar, /[؀-ۿ]/)
  }
})

test("an unknown error is the general failure; a known code keeps its words", () => {
  assert.equal(errorText("bad_password"), copy.errors.bad_password)
  assert.equal(errorText(new Error("unreachable")), copy.errors.unreachable)
  assert.equal(errorText("mystery"), copy.errors.failed)
  assert.equal(errorText(undefined), copy.errors.failed)
  assert.equal(errorCode("bad_password"), "bad_password")
  assert.equal(errorCode({}), "failed")
})

test("addresses split on commas, semicolons, spaces and Arabic commas", () => {
  assert.deepEqual(splitAddresses("a@b.com, c@d.com;e@f.com  g@h.com،i@j.com"), ["a@b.com", "c@d.com", "e@f.com", "g@h.com", "i@j.com"])
  assert.deepEqual(splitAddresses("  "), [])
})

test("Re: is added once", () => {
  assert.equal(replySubject("hello"), "Re: hello")
  assert.equal(replySubject("RE: hello"), "RE: hello")
  assert.equal(replySubject("  "), "Re:")
})

test("a reply starts at the sender, with the original quoted", () => {
  const d = replyDraft({ from: { name: "Sara", addr: "sara@x.com" }, subject: "Quote", body: "line1\nline2", date: null })
  assert.equal(d.to, "sara@x.com")
  assert.equal(d.subject, "Re: Quote")
  assert.ok(d.body.includes("> line1\n> line2"))
  assert.ok(d.body.startsWith("\n\n"))
})

test("who prefers the name, then the address", () => {
  assert.equal(who({ name: "Sara", addr: "s@x.com" }, "?"), "Sara")
  assert.equal(who({ name: "", addr: "s@x.com" }, "?"), "s@x.com")
  assert.equal(who({ name: "", addr: "" }, "?"), "?")
  assert.equal(who(null, "?"), "?")
})

test("dates and sizes read short", () => {
  assert.equal(whenShort(null, 0, "en"), "")
  assert.equal(whenShort("nope", 0, "en"), "")
  assert.match(whenShort("2020-01-05T10:00:00Z", Date.parse("2026-12-01T00:00:00Z"), "en"), /Jan/)
  assert.equal(sizeText(512), "512 B")
  assert.equal(sizeText(2048), "2 KB")
  assert.equal(sizeText(3 * 1024 * 1024), "3 MB")
})
