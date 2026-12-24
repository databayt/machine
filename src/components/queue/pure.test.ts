import assert from "node:assert/strict"
import { test } from "node:test"

import type { EmailQueueRow } from "../sales/email-queue-types.ts"
import { MAX_SUBJECT } from "./config.ts"
import { brandNotes, draftOf, filterRows, groupRows, isDirty, patchRow, preview, problemOf, queueHref } from "./pure.ts"

const row = (id: string, status: string, brand = "hogwarts"): EmailQueueRow => ({
  id, brand, status, kind: "opener", name: id, to: "a@b.c", subject: "s", body: "b", edited: false, canEdit: true, canHold: true, canTop: true, note: "", sentAt: null,
})

test("rows are grouped in the script's order; failed and bounced sit with the sent", () => {
  const rows = [row("2", "queued"), row("1", "queued"), row("3", "held"), row("4", "sent"), row("5", "bounced"), row("6", "failed")]
  assert.deepEqual(groupRows(rows).map((g) => [g.id, g.rows.map((r) => r.id)]), [["waiting", ["2", "1"]], ["held", ["3"]], ["sent", ["4", "5", "6"]]])
  assert.deepEqual(groupRows([row("3", "held")]).map((g) => g.id), ["held"])
  assert.deepEqual(groupRows([]), [])
})

test("the brand filter narrows rows and notes", () => {
  const rows = [row("1", "queued"), row("2", "queued", "databayt")]
  assert.equal(filterRows(rows, "all").length, 2)
  assert.deepEqual(filterRows(rows, "databayt").map((r) => r.id), ["2"])
  const brands = [
    { brand: "hogwarts", on: true, waiting: 1, why: "", needsPerson: false },
    { brand: "databayt", on: false, waiting: 0, why: "", needsPerson: false },
  ]
  assert.deepEqual(brandNotes(brands, "all").map((b) => b.brand), ["databayt"])
  assert.deepEqual(brandNotes([{ ...brands[0]!, on: null, why: "daily cap reached (3/3)" }], "all").length, 1)
  assert.deepEqual(brandNotes(brands, "hogwarts"), [])
})

test("a draft is dirty only while its words differ, and says why it cannot be saved", () => {
  const d = draftOf(row("1", "queued"))
  assert.equal(isDirty(null), false)
  assert.equal(isDirty(d), false)
  assert.equal(isDirty({ ...d, body: "new" }), true)
  assert.equal(problemOf(d), null)
  assert.equal(problemOf({ subject: " ", body: "b" }), "noSubject")
  assert.equal(problemOf({ subject: "😀".repeat(MAX_SUBJECT), body: "b" }), null)
  assert.equal(problemOf({ subject: "a".repeat(MAX_SUBJECT + 1), body: "b" }), "longSubject")
  assert.equal(problemOf({ subject: "s", body: "\n" }), "noBody")
  assert.equal(problemOf({ subject: "s", body: "a".repeat(4001) }), "longBody")
})

test("a changed row replaces its old self; preview is one line; the open row is in the address", () => {
  const next = patchRow([row("1", "queued"), row("2", "queued")], row("2", "held"))
  assert.deepEqual(next.map((r) => r.status), ["queued", "held"])
  assert.equal(preview("  one\n\ntwo  "), "one two")
  assert.equal(queueHref("ar"), "/ar/queue/")
  assert.equal(queueHref("en", "databayt:x"), "/en/queue/?item=databayt%3Ax")
})
