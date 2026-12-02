import assert from "node:assert/strict"
import { test } from "node:test"

import { copy, MAILBOXES, READER_SANDBOX } from "./config.ts"
import {
  addressOfBox,
  boxOf,
  defaultMailbox,
  errorCode,
  errorText,
  folderByRole,
  folderFromParam,
  folderLabel,
  hasReplyPrefix,
  mailQuery,
  normalizeSubject,
  readerDoc,
  replyDraft,
  replySubject,
  roleOf,
  sizeText,
  splitAddresses,
  threads,
  who,
  whenShort,
} from "./pure.ts"
import type { MailFolder, MailSummary } from "./types.ts"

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

const row = (uid: number, over: Partial<MailSummary> = {}): MailSummary => ({
  uid,
  from: { name: "", addr: `u${uid}@x.com` },
  to: [],
  subject: `subject ${uid}`,
  date: `2026-11-${String(10 + uid).padStart(2, "0")}T10:00:00Z`,
  seen: true,
  snippet: "",
  messageId: `<m${uid}@x>`,
  inReplyTo: null,
  references: [],
  hasAttachments: false,
  ...over,
})

test("subjects lose their reply and forward prefixes, in English and Arabic", () => {
  assert.equal(normalizeSubject("Re: RE: Fwd: Hello  World"), "hello world")
  assert.equal(normalizeSubject("ردّ: عرض سعر"), "عرض سعر")
  assert.equal(normalizeSubject("Re[2]: x"), "x")
  assert.equal(normalizeSubject("Reply to the offer"), "reply to the offer")
  assert.equal(hasReplyPrefix("Re: x"), true)
  assert.equal(hasReplyPrefix("x"), false)
})

test("a chain of replies is one conversation; unrelated mail stays apart", () => {
  const list = [
    row(5, { subject: "Re: Offer", messageId: "<m5@x>", inReplyTo: "<m3@x>", references: ["<m1@x>", "<m3@x>"] }),
    row(4, { subject: "Lunch?" }),
    row(3, { subject: "Re: Offer", messageId: "<m3@x>", inReplyTo: "<m1@x>", references: ["<m1@x>"], seen: false }),
    row(1, { subject: "Offer", messageId: "<m1@x>" }),
    row(2, { subject: "Offer", messageId: "<m2@x>" }),
  ]
  const t = threads(list)
  assert.equal(t.length, 3)
  const offer = t.find((x) => x.items.some((m) => m.uid === 5))!
  assert.deepEqual(offer.items.map((m) => m.uid), [5, 3, 1])
  assert.equal(offer.latest.uid, 5)
  assert.equal(offer.unread, 1)
  // Same subject, no link and no reply prefix: two messages, not one.
  assert.deepEqual(t.map((x) => x.latest.uid), [5, 4, 2])
})

test("a reply that lost its headers joins by subject; a mere same-subject original does not", () => {
  const t = threads([
    row(2, { subject: "Re: Quote for Hogwarts", messageId: null, inReplyTo: null }),
    row(1, { subject: "Quote for Hogwarts" }),
  ])
  assert.equal(t.length, 1)
  assert.equal(t[0].items.length, 2)
  const apart = threads([row(2, { subject: "Report" }), row(1, { subject: "Report" })])
  assert.equal(apart.length, 2)
  assert.equal(threads([]).length, 0)
})

test("a thread knows when a message in it has a file", () => {
  const t = threads([row(2, { inReplyTo: "<m1@x>" }), row(1, { hasAttachments: true })])
  assert.equal(t.length, 1)
  assert.equal(t[0].hasAttachments, true)
})

test("the address bar names a mailbox and a folder", () => {
  assert.equal(boxOf("hi@databayt.org"), "hi")
  assert.equal(addressOfBox("sales"), "sales@databayt.org")
  assert.equal(addressOfBox(" HI "), "hi@databayt.org")
  assert.equal(addressOfBox("nobody"), null)
  assert.equal(addressOfBox(null), null)
  assert.equal(mailQuery("hi@databayt.org", "Archive"), "?box=hi&folder=Archive")
  assert.equal(mailQuery("sales@databayt.org", "INBOX"), "?box=sales")
  assert.equal(mailQuery("hi@databayt.org", "Projects/2026"), "?box=hi&folder=Projects%2F2026")
  const folders = [{ name: "INBOX" }, { name: "Archive" }]
  assert.equal(folderFromParam("Archive", folders), "Archive")
  assert.equal(folderFromParam("Nope", folders), "INBOX")
  assert.equal(folderFromParam(null, folders), "INBOX")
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

test("the reader's document is sealed: no script, a CSP, auto direction, links outside", () => {
  const doc = readerDoc("<p>مرحبا</p>", { allowRemote: false })
  assert.match(doc, /<div dir="auto"><p>مرحبا<\/p><\/div>/)
  assert.match(doc, /Content-Security-Policy/)
  assert.match(doc, /default-src 'none'/)
  assert.match(doc, /img-src data:;/)
  assert.doesNotMatch(doc, /<script/i)
  assert.match(doc, /<base target="_blank">/)
  assert.match(readerDoc("x", { allowRemote: true }), /img-src data: https: http:;/)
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
