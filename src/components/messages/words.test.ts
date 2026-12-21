// node --test src/components/messages/words.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { copy, READER_SANDBOX } from "./config.ts"
import { countOf, folderByRole, roleOf } from "./route.ts"
import { countLine, errorCode, errorText, folderLabel, sentNotice, splitAddresses, whenShort, who } from "./words.ts"
import type { MailFolder } from "./types.ts"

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
  assert.equal(errorCode("send_password"), "send_password")
  assert.match(errorText("send_password").en, /can.t send yet/)
  assert.match(errorText("send_password").ar, /[؀-ۿ]/)
})

test("addresses split on commas, semicolons, spaces and Arabic commas", () => {
  assert.deepEqual(splitAddresses("a@b.com, c@d.com;e@f.com  g@h.com،i@j.com"), ["a@b.com", "c@d.com", "e@f.com", "g@h.com", "i@j.com"])
  assert.deepEqual(splitAddresses("  "), [])
})

test("who prefers the name, then the address", () => {
  assert.equal(who({ name: "Sara", addr: "s@x.com" }, "?"), "Sara")
  assert.equal(who({ name: "", addr: "s@x.com" }, "?"), "s@x.com")
  assert.equal(who({ name: "", addr: "" }, "?"), "?")
  assert.equal(who(null, "?"), "?")
})

test("dates read short", () => {
  assert.equal(whenShort(null, 0, "en"), "")
  assert.equal(whenShort("nope", 0, "en"), "")
  assert.match(whenShort("2020-01-05T10:00:00Z", Date.parse("2026-12-01T00:00:00Z"), "en"), /Jan/)
})

test("folders are named by their role, then by their own name", () => {
  const f: MailFolder[] = [
    { name: "INBOX", label: "INBOX", role: "inbox" },
    { name: "Deleted Items", label: "Deleted Items", role: "trash" },
    { name: "Clients.VIP", label: "Clients.VIP", role: "other" },
  ]
  assert.equal(folderLabel(f[0], "ar"), copy.inbox.ar)
  assert.equal(folderLabel(f[1], "en"), copy.trash.en)
  assert.equal(folderLabel(f[2], "en"), "VIP")
  assert.equal(folderByRole(f, "trash"), "Deleted Items")
  assert.equal(folderByRole(f, "archive"), null)
  assert.equal(roleOf(f, "Deleted Items"), "trash")
  assert.equal(roleOf([], "INBOX"), "inbox")
  assert.equal(roleOf(f, "Zzz"), "other")
})

test("every new word has both languages", () => {
  for (const [k, v] of Object.entries(copy)) {
    if (k === "errors") continue
    const t = v as { en: string; ar: string }
    assert.ok(t.en.trim(), k)
    assert.match(t.ar, /[؀-ۿ]/, k)
  }
})

test("the reader sandbox can never run scripts or reach the app", () => {
  assert.doesNotMatch(READER_SANDBOX, /allow-scripts|allow-same-origin|allow-top-navigation|allow-forms|allow-modals/)
})

test("counts: a folder's numbers by server name, and the line under the title", () => {
  const counts = [
    { name: "INBOX", total: 15456, unseen: 15195 },
    { name: "Archive", total: 3, unseen: 0 },
  ]
  assert.deepEqual(countOf(counts, "Archive"), { name: "Archive", total: 3, unseen: 0 })
  assert.equal(countOf(counts, "Nope"), null)
  assert.equal(countOf(undefined, "INBOX"), null)
  assert.equal(countLine(15456, 15195, "en"), "15,456 messages, 15,195 unread")
  assert.ok(countLine(2, 1, "ar").includes("رسالة"))
})

test("a draft that changed on the server has words in both languages", () => {
  assert.equal(errorCode("draft_changed"), "draft_changed")
  const t = errorText("draft_changed")
  assert.ok(t.en.trim())
  assert.match(t.ar, /[؀-ۿ]/)
})

test("after a send the notice says what became of the draft, in both languages", () => {
  assert.equal(sentNotice({ filed: true, draftKept: false }, false), copy.sentOk)
  assert.equal(sentNotice({ filed: false, draftKept: false }, false), copy.notFiled)
  assert.equal(sentNotice({ filed: true, draftKept: false }, true), copy.draftGone)
  assert.equal(sentNotice({ filed: true, draftKept: true }, true), copy.draftKept)
  const both = sentNotice({ filed: false, draftKept: true }, true)
  assert.ok(both.en.includes(copy.notFiled.en) && both.en.includes(copy.draftKept.en))
  assert.ok(both.ar.includes(copy.notFiled.ar) && both.ar.includes(copy.draftKept.ar))
})
