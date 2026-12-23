import assert from "node:assert/strict"
import { test } from "node:test"

import { flatRows, isFollowup, otherLanes, resultOf, timeOf, localTime, needsPerson, outIds, sentLine, waitingLanes, waitWords, whyWaits } from "./out-pure.ts"
import type { LaneRow, OutLane, OutToday } from "./types.ts"

const lane = (o: Partial<OutLane>): OutLane => ({ brand: "hogwarts", lane: "schools", channel: "email", on: true, cap: 3, sentToday: 2, status: null, sent: [], next: [], ready: 0, ...o }) as OutLane
const row = (brand: string, id: string, state: string) => ({ brand, id, state }) as LaneRow

test("the sent line says how many of the limit", () => {
  assert.equal(sentLine({ sentToday: 2, cap: 3 }, false), "2 of 3 sent today")
  assert.equal(sentLine({ sentToday: 0, cap: 0 }, false), "0 sent today")
  assert.match(sentLine({ sentToday: 2, cap: 3 }, true), /2 من 3/)
})
test("why nothing goes only shows while the clock waits", () => {
  assert.equal(whyWaits({ status: { do: "wait", why: "Quiet hours", needsPerson: false, at: "" } }), "Quiet hours")
  assert.equal(whyWaits({ status: { do: "send", why: "ok", needsPerson: false, at: "" } }), "")
  assert.equal(whyWaits({ status: null }), "")
  assert.equal(needsPerson({ status: { do: "digest", why: "", needsPerson: true, at: "" } }), true)
  assert.equal(needsPerson({ status: null }), false)
})
test("the waiting lanes leave out the ones already in the out list", () => {
  const w = waitingLanes([row("hogwarts", "schools", "active"), row("hogwarts", "nurseries", "waiting-for-list"), row("mkan", "brokers", "waiting-for-person"), row("mkan", "hosts", "parked")], [{ brand: "hogwarts", lane: "schools" }])
  assert.deepEqual(w.list.map((r) => r.id), ["nurseries"])
  assert.deepEqual(w.person.map((r) => r.id), ["brokers"])
  assert.deepEqual(waitingLanes(null, []), { list: [], person: [] })
})
test("a lane is in the out list, waits, or is one of the others: none is missing", () => {
  const rows = [row("hogwarts", "schools", "active"), row("hogwarts", "nurseries", "waiting-for-list"), row("mkan", "hosts", "parked"), row("mkan", "tenants", "active")]
  const out = [{ brand: "hogwarts", lane: "schools" }]
  assert.deepEqual(otherLanes(rows, out).map((r) => r.id), ["hosts", "tenants"])
  const w = waitingLanes(rows, out)
  assert.equal(w.list.length + w.person.length + otherLanes(rows, out).length + out.length, rows.length)
  assert.deepEqual(otherLanes(null, []), [])
})
test("the collapsed words count the lanes", () => {
  assert.equal(waitWords(1, "list", false), "1 lane waits for a list")
  assert.equal(waitWords(4, "person", false), "4 lanes wait for a person")
})
test("ids are listed once and sorted; a row says whether it is a follow-up", () => {
  const out = { lanes: [lane({ sent: [{ companyId: "b", variant: "v", kind: "opener", at: "2026-12-21T08:00:00Z", status: "sent" }], next: [{ companyId: "a", variant: "v", kind: "followup" }, { companyId: "b", variant: "v", kind: "opener" }] })] } as unknown as OutToday
  assert.deepEqual(outIds(out), ["a", "b"])
  assert.deepEqual(outIds(null), [])
  assert.equal(isFollowup({ kind: "followup" }), true)
})
test("a time shows as hours and minutes; a bad one as nothing", () => {
  assert.match(localTime("2026-12-21T10:05:00Z"), /^\d{2}:\d{2}$/)
  assert.equal(localTime("nope"), "")
  assert.equal(localTime(null), "")
})
test("the rows of all lanes join into a sent list, latest first, and a next list in order", () => {
  const out = {
    lanes: [
      lane({ sent: [{ companyId: "a", variant: "v", kind: "opener", at: "2026-12-21T08:00:00Z", status: "sent" }], next: [{ companyId: "n1", variant: "v", kind: "opener" }] }),
      lane({ lane: "hosts", sent: [{ companyId: "b", variant: "v", kind: "opener", at: "2026-12-21T09:00:00Z", status: "sent" }], next: [{ companyId: "n2", variant: "v", kind: "followup" }] }),
    ],
  } as unknown as OutToday
  const f = flatRows(out)
  assert.deepEqual(f.sent.map((i) => i.row.companyId), ["b", "a"])
  assert.deepEqual(f.next.map((i) => i.row.companyId), ["n1", "n2"])
  assert.deepEqual(flatRows(null), { sent: [], next: [] })
})
test("only a sent row has a time and a result", () => {
  assert.equal(timeOf({ companyId: "a", variant: "v", kind: "opener", at: "2026-12-21T08:00:00Z", status: "failed" }), "2026-12-21T08:00:00Z")
  assert.equal(resultOf({ companyId: "a", variant: "v", kind: "opener", at: "x", status: "failed" }), "failed")
  assert.equal(timeOf({ companyId: "a", variant: "v", kind: "opener" }), "")
  assert.equal(resultOf({ companyId: "a", variant: "v", kind: "opener" }), "")
})
