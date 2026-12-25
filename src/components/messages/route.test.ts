// node --test src/components/messages/route.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { MAILBOXES } from "./config.ts"
import {
  addressOfBox,
  allFolderOf,
  allQuery,
  boxOf,
  defaultMailbox,
  escLeavesFull,
  folderFromParam,
  isAllBox,
  mailQuery,
  offeredMailboxes,
  onlyMailbox,
  pickedMailbox,
  selectionOf,
} from "./route.ts"

test("sales and business open sales@, everyone else hi@", () => {
  assert.equal(defaultMailbox("sales"), "sales@databayt.org")
  assert.equal(defaultMailbox(" Business "), "sales@databayt.org")
  for (const d of ["support", "tech", "", null, undefined]) assert.equal(defaultMailbox(d), "hi@databayt.org")
  assert.deepEqual(
    MAILBOXES.map((m) => m.address),
    ["hi@databayt.org", "sales@databayt.org", "hi@sajiyah.com"],
  )
})

test("the address bar names a mailbox and a folder", () => {
  assert.equal(boxOf("hi@databayt.org"), "hi")
  assert.equal(addressOfBox("hi"), "hi@databayt.org")
  assert.equal(addressOfBox(boxOf("hi@sajiyah.com")), "hi@sajiyah.com")
  assert.equal(new Set(MAILBOXES.map((m) => boxOf(m.address))).size, MAILBOXES.length)
  assert.deepEqual(offeredMailboxes([]), ["hi@databayt.org", "sales@databayt.org"])
  assert.ok(offeredMailboxes(["hi@sajiyah.com"]).includes("hi@sajiyah.com"))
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
