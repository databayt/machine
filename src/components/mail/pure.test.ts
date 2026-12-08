import assert from "node:assert/strict"
import { test } from "node:test"

import { copy, MAILBOXES, READER_SANDBOX } from "./config.ts"
import {
  allFolderOf,
  allQuery,
  countLine,
  countOf,
  forwardDraft,
  forwardSubject,
  isAllBox,
  mergePages,
  replyAllDraft,
  selectionOf,
  threadsAcross,
  addressOfBox,
  boxOf,
  defaultMailbox,
  errorCode,
  errorText,
  escLeavesFull,
  folderByRole,
  folderFromParam,
  folderLabel,
  hasReplyPrefix,
  mailQuery,
  normalizeSubject,
  onlyMailbox,
  pickedMailbox,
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
  answered: false,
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

// ---- the three-pane screen ----

const sum = (uid: number, date: string, over: Partial<MailSummary> = {}): MailSummary => ({
  uid,
  from: { name: "A", addr: "a@x.org" },
  to: [],
  subject: `s${uid}`,
  date,
  seen: false,
  answered: false,
  snippet: "",
  messageId: `<${uid}@x>`,
  inReplyTo: null,
  references: [],
  hasAttachments: false,
  ...over,
})

test("the merged boxes: all names no mailbox, the role defaults to inbox, the query round-trips", () => {
  assert.equal(isAllBox(" ALL "), true)
  assert.equal(isAllBox("hi"), false)
  assert.equal(addressOfBox("all"), null)
  assert.equal(allFolderOf("sent"), "sent")
  assert.equal(allFolderOf("Drafts"), "drafts")
  assert.equal(allFolderOf("Junk"), "junk")
  assert.equal(allFolderOf("archive"), "archive")
  assert.equal(allFolderOf("trash"), "trash")
  assert.equal(allFolderOf("other"), "inbox")
  assert.equal(allFolderOf(null), "inbox")
  assert.equal(allQuery("inbox"), "?box=all")
  assert.equal(allQuery("sent"), "?box=all&folder=sent")
  assert.equal(allQuery("Archive"), "?box=all&folder=archive")
  assert.equal(allQuery("drafts", { uid: 7, box: "hi", folder: "Drafts" }), "?box=all&folder=drafts&uid=7&a=hi&f=Drafts")
  assert.equal(mailQuery("hi@databayt.org", "Archive", { uid: 5 }), "?box=hi&folder=Archive&uid=5")
  assert.equal(mailQuery("sales@databayt.org", "INBOX", { uid: 5 }), "?box=sales&uid=5")
  assert.deepEqual(selectionOf(new URLSearchParams("box=all&uid=7&a=hi&f=INBOX.Sent")), { uid: 7, box: "hi", folder: "INBOX.Sent" })
  assert.deepEqual(selectionOf(new URLSearchParams("box=hi&uid=7")), { uid: 7, box: undefined, folder: undefined })
  assert.equal(selectionOf(new URLSearchParams("box=hi&uid=x")), null)
  assert.equal(selectionOf(new URLSearchParams("box=hi")), null)
  assert.equal(selectionOf(new URLSearchParams("uid=0")), null)
})

test("mergePages: page N of each mailbox, newest first, each row remembers its mailbox and folder", () => {
  const hi = { items: [sum(9, "2026-12-05T10:00:00Z"), sum(3, "2026-12-01T10:00:00Z")], total: 40, page: 0, hasMore: false }
  const sales = { items: [sum(9, "2026-12-04T10:00:00Z"), sum(2, "2026-12-06T08:00:00Z")], total: 12, page: 0, hasMore: true }
  const out = mergePages([
    { address: "hi@databayt.org", folder: "INBOX", page: hi },
    { address: "sales@databayt.org", folder: "INBOX.Sent", page: sales },
  ])
  assert.deepEqual(
    out.items.map((r) => [r.address, r.folder, r.uid]),
    [
      ["sales@databayt.org", "INBOX.Sent", 2],
      ["hi@databayt.org", "INBOX", 9],
      ["sales@databayt.org", "INBOX.Sent", 9],
      ["hi@databayt.org", "INBOX", 3],
    ],
  )
  assert.equal(out.total, 52)
  assert.equal(out.hasMore, true)
  assert.deepEqual(mergePages([]), { items: [], total: 0, hasMore: false })
})

test("threadsAcross: equal uids in two mailboxes stay two conversations", () => {
  const rows = mergePages([
    { address: "hi@databayt.org", folder: "INBOX", page: { items: [sum(1, "2026-12-05T10:00:00Z", { messageId: "<a>" })], total: 1, page: 0, hasMore: false } },
    { address: "sales@databayt.org", folder: "INBOX", page: { items: [sum(1, "2026-12-05T09:00:00Z", { messageId: "<a>" })], total: 1, page: 0, hasMore: false } },
  ]).items
  const ts = threadsAcross(rows)
  assert.equal(ts.length, 2)
  assert.deepEqual(ts.map((t) => t.latest.address), ["hi@databayt.org", "sales@databayt.org"])
})

const full = {
  from: { name: "Sara", addr: "sara@x.org" },
  to: [
    { name: "", addr: "hi@databayt.org" },
    { name: "Omar", addr: "Omar@x.org" },
  ],
  cc: [
    { name: "", addr: "omar@x.org" },
    { name: "", addr: "lina@x.org" },
  ],
  subject: "Plan",
  body: "line1\nline2",
  date: "2026-12-05T10:00:00Z",
}

test("replyAllDraft: sender in To, the rest on Cc, never the own address, nobody twice", () => {
  const d = replyAllDraft(full, "HI@databayt.org")
  assert.equal(d.to, "sara@x.org")
  assert.equal(d.cc, "Omar@x.org, lina@x.org")
  assert.equal(d.subject, "Re: Plan")
  assert.ok(d.body.includes("> line1\n> line2"))
  // Answering a message the own address sent goes to its recipients.
  const mine = replyAllDraft({ ...full, from: { name: "", addr: "hi@databayt.org" } }, "hi@databayt.org")
  assert.equal(mine.to, "Omar@x.org")
  assert.equal(mine.cc, "lina@x.org")
})

test("forwardDraft: Fwd: once, nobody in To, a quoted header then the original", () => {
  assert.equal(forwardSubject("Plan"), "Fwd: Plan")
  assert.equal(forwardSubject("Fwd: Plan"), "Fwd: Plan")
  assert.equal(forwardSubject("FW: Plan"), "FW: Plan")
  const d = forwardDraft(full)
  assert.equal(d.to, "")
  assert.equal(d.subject, "Fwd: Plan")
  assert.ok(d.body.includes("---------- Forwarded message ----------"))
  assert.ok(d.body.includes("From: Sara <sara@x.org>"))
  assert.ok(d.body.includes("Subject: Plan"))
  assert.ok(d.body.includes("To: hi@databayt.org, Omar <Omar@x.org>"))
  assert.ok(d.body.includes("Cc: omar@x.org, lina@x.org"))
  assert.ok(d.body.endsWith("\n\nline1\nline2"))
  assert.equal(forwardDraft({ ...full, cc: [], date: null }).body.includes("Cc:"), false)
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

test("the mailbox filter: a remembered pick counts only while that mailbox is connected", () => {
  const hi = MAILBOXES[0].address
  const sales = MAILBOXES[1].address
  assert.equal(pickedMailbox("all", [hi, sales]), null)
  assert.equal(pickedMailbox(null, [hi]), null)
  assert.equal(pickedMailbox("nobody", [hi]), null)
  assert.equal(pickedMailbox("sales", [hi, sales]), sales)
  assert.equal(pickedMailbox("sales", [hi]), null)
  assert.equal(pickedMailbox("sales", null), sales)
})

test("the mailbox filter narrows a per-mailbox map, and keeps all of it for All", () => {
  const map = { [MAILBOXES[0].address]: 1, [MAILBOXES[1].address]: 2 }
  assert.deepEqual(onlyMailbox(map, MAILBOXES[1].address), { [MAILBOXES[1].address]: 2 })
  assert.equal(onlyMailbox(map, null), map)
  assert.deepEqual(onlyMailbox(map, "other@x.org"), {})
  // An old single-mailbox link goes to the merged view of the same role; a role outside the six is the inbox.
  assert.equal(allQuery("archive"), "?box=all&folder=archive")
  assert.equal(allQuery("other"), "?box=all")
})

test("Esc leaves full screen only when nothing else took it", () => {
  assert.equal(escLeavesFull({ key: "Escape", defaultPrevented: false }, false), true)
  assert.equal(escLeavesFull({ key: "Escape", defaultPrevented: true }, false), false)
  assert.equal(escLeavesFull({ key: "Escape", defaultPrevented: false }, true), false)
  assert.equal(escLeavesFull({ key: "a", defaultPrevented: false }, false), false)
})
