import assert from "node:assert/strict"
import { test } from "node:test"

import { decideFailure, decideOpen, openIds, reduceDecide, requestCards } from "./requests-pure.ts"
import type { MachineMessage } from "./types.ts"

const msg = (id: string, over: Partial<MachineMessage> & { body?: Partial<MachineMessage["body"]> } = {}): MachineMessage => ({
  id,
  from: "hassan",
  to: "abdout",
  kind: "request",
  body: { text: "hassan asks for crm.user (mkan) - approve or decline in Kun.", requestId: `req-${id}`, ...over.body },
  createdAt: "2026-12-04T10:00:00Z",
  readAt: null,
  ...over,
  ...({} as object),
}) as MachineMessage

test("a request message becomes a card with who, what and where", () => {
  const [c] = requestCards([msg("m1")])
  assert.deepEqual([c.who, c.type, c.workspace, c.requestId], ["hassan", "crm.user", "mkan", "req-m1"])
  const [plain] = requestCards([msg("m2", { body: { text: "nour asks for mailbox - approve or decline in Kun.", requestId: "r2" } })])
  assert.deepEqual([plain.who, plain.type, plain.workspace], ["nour", "mailbox", null])
})

test("a message that is not a request, or carries no request id, is no card", () => {
  assert.equal(requestCards([msg("n", { kind: "note" })]).length, 0)
  assert.equal(requestCards([msg("o", { body: { text: "hassan asks for crm.user", requestId: undefined } })]).length, 0)
  assert.equal(requestCards([msg("p", { body: { text: "x", requestId: "../etc" } })]).length, 0)
})

test("text kun did not phrase still shows, under the sender", () => {
  const [c] = requestCards([msg("q", { body: { text: "something else", requestId: "r9" } })])
  assert.deepEqual([c.who, c.type, c.text], ["hassan", "", "something else"])
})

test("cards come newest first", () => {
  const list = [msg("a", { createdAt: "2026-12-01T00:00:00Z" }), msg("b", { createdAt: "2026-12-03T00:00:00Z" })]
  assert.deepEqual(requestCards(list).map((c) => c.messageId), ["b", "a"])
})

test("only what was first seen unread stays open, and a decided one leaves", () => {
  const list = [msg("a", { readAt: "2026-12-02T00:00:00Z" }), msg("b")]
  assert.deepEqual(openIds([], list, []), ["req-b"])
  assert.deepEqual(openIds(["req-a"], list, []), ["req-a", "req-b"])
  assert.deepEqual(openIds(["req-a"], list, ["req-a", "req-b"]), [])
  assert.deepEqual(openIds(["req-b"], list, []), ["req-b"])
})

test("a card is decided once; a 403 hides it, a 409 says it is gone, other errors can be retried", () => {
  let s = reduceDecide(decideOpen, { t: "decide", decision: "approve" })
  assert.equal(s.phase, "deciding")
  assert.equal(reduceDecide(s, { t: "decide", decision: "decline" }).phase, "deciding")
  assert.equal(reduceDecide(s, { t: "ok", decision: "approve" }).phase, "approved")
  assert.equal(reduceDecide(s, { t: "ok", decision: "decline" }).phase, "declined")
  assert.equal(reduceDecide(s, decideFailure("only a lead can decide a request")).phase, "hidden")
  assert.equal(reduceDecide(s, decideFailure("kun answered 403: x")).phase, "hidden")
  assert.equal(reduceDecide(s, decideFailure("kun answered 409: not_pending")).phase, "gone")
  s = reduceDecide(s, decideFailure("could not reach kun"))
  assert.deepEqual([s.phase, s.note], ["error", "could not reach kun"])
  assert.equal(reduceDecide(s, { t: "decide", decision: "approve" }).phase, "deciding")
  assert.equal(reduceDecide({ phase: "approved", note: "" }, { t: "decide", decision: "decline" }).phase, "approved")
})
