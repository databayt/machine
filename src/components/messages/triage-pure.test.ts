// node --test src/components/messages/triage-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { needsAnswer, needsCount, threadTriage, triageIndex } from "./triage-pure.ts"
import type { MailRow, Thread, TriageItem } from "./types.ts"

const row = (uid: number, messageId: string | null, date: string | null, address = "sales@databayt.org"): MailRow => ({
  address,
  folder: "INBOX",
  uid,
  from: { name: "", addr: "a@x.sd" },
  to: [],
  subject: "s",
  date,
  seen: true,
  answered: false,
  snippet: "",
  messageId,
  inReplyTo: null,
  references: [],
  hasAttachments: false,
})
const thread = (...items: MailRow[]): Thread => ({ key: items[0].uid, items, latest: items[0], unread: 0, hasAttachments: false })
const item = (messageId: string | null, needsAnswer: boolean, address = "sales@databayt.org"): TriageItem => ({
  address,
  messageId,
  uid: null,
  label: "Lead",
  needsAnswer,
  receivedAt: null,
  crmUrl: null,
  draft: null,
})

test("a row finds its triage by mailbox and Message-ID, never by uid", () => {
  const index = triageIndex([item("<a@x>", true), item(null, true)])
  assert.equal(index.size, 1)
  assert.ok(threadTriage(index, thread(row(1, "<a@x>", null))))
  assert.equal(threadTriage(index, thread(row(1, "<a@x>", null, "hi@databayt.org"))), null)
  assert.equal(threadTriage(index, thread(row(1, null, null))), null)
})

test("a conversation takes the triage of its newest message that has one", () => {
  const index = triageIndex([item("<old@x>", true)])
  assert.equal(threadTriage(index, thread(row(2, "<new@x>", null), row(1, "<old@x>", null)))?.messageId, "<old@x>")
})

test("needs an answer keeps only those, oldest first, undated last", () => {
  const index = triageIndex([item("<a@x>", true), item("<b@x>", true), item("<c@x>", false), item("<d@x>", true)])
  const got = needsAnswer(
    [thread(row(1, "<a@x>", "2026-12-20T10:00:00Z")), thread(row(2, "<b@x>", "2026-12-18T10:00:00Z")), thread(row(3, "<c@x>", "2026-12-01T10:00:00Z")), thread(row(4, "<d@x>", null)), thread(row(5, "<zz@x>", "2026-12-02T10:00:00Z"))],
    index,
  )
  assert.deepEqual(
    got.map((t) => t.latest.uid),
    [2, 1, 4],
  )
})

test("the count is per mailbox or for both", () => {
  const index = triageIndex([item("<a@x>", true), item("<b@x>", true, "hi@databayt.org"), item("<c@x>", false)])
  assert.equal(needsCount(index, null), 2)
  assert.equal(needsCount(index, ["hi@databayt.org"]), 1)
})
