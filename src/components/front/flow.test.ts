// node --test src/components/front/flow.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { isFresh } from "./flow.ts"
import { fail, sane } from "./reply.ts"

test("what follows an answered turn is a first message again; what follows a real turn is not", () => {
  const answered = [{ front: "answer" }, { front: "answer" }]
  assert.equal(isFresh(answered, null), true)
  assert.equal(isFresh([], null), true)
  assert.equal(isFresh([...answered, { front: "split" }], null), true)
  assert.equal(isFresh([{}, {}], null), false)
  assert.equal(isFresh([...answered, {}, {}], null), false)
  assert.equal(isFresh([{ result: { source: "x" } }], null), true)
  assert.equal(isFresh(answered, "session-1"), false, "a session means a run happened")
})

test("a reply from Rust is checked before it is used", () => {
  assert.deepEqual(sane({ ok: false, reason: "timeout", ms: 12000 }), { ok: false, reason: "timeout", ms: 12000 })
  assert.deepEqual(sane(null), fail("bad_reply"))
  assert.deepEqual(sane({ ok: "yes" }), fail("bad_reply"))
  assert.deepEqual(sane({ ok: false }), { ok: false, reason: "bad_reply", ms: 0 })
  assert.deepEqual(sane({ ok: true, op: "decide" }), fail("bad_reply"))
  assert.deepEqual(sane({ ok: true, op: "split", steps: "no" }), fail("bad_reply"))
  const good = sane({ ok: true, op: "brief", brief: { task: "t", details: [], missing: [] }, ms: 5.4 })
  assert.equal(good.ok && good.op, "brief")
  assert.equal(good.ms, 5)
})
