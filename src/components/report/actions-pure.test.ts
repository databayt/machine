import assert from "node:assert/strict"
import { test } from "node:test"

import { baseMime, errorCode, toMineResult, toSubmitResult } from "./actions-pure.ts"

test("rust errors sort into the block's codes", () => {
  assert.equal(errorCode("no machine token: ask Abdout for one and paste it in settings"), "config")
  assert.equal(errorCode("kun answered 401: {}"), "config")
  assert.equal(errorCode("kun answered 422: bad"), "invalid")
  assert.equal(errorCode("report is not an object"), "invalid")
  assert.equal(errorCode("could not reach kun: timeout"), "unavailable")
  assert.equal(errorCode(undefined), "unavailable")
})

test("a submit answer keeps the issue only when it was filed", () => {
  assert.deepEqual(toSubmitResult({ ref: "r1", status: "received" }), { ok: true, ref: "r1", status: "received" })
  assert.deepEqual(toSubmitResult({ ref: "r1", status: "filed", issue: { number: 7, url: "u" } }), {
    ok: true,
    ref: "r1",
    status: "filed",
    issue: { number: 7, url: "u" },
  })
  assert.deepEqual(toSubmitResult({ ref: "r1", status: "filed" }), { ok: true, ref: "r1", status: "received" })
  assert.deepEqual(toSubmitResult({ status: "filed" }), { ok: false, error: "unavailable" })
  assert.deepEqual(toSubmitResult(null), { ok: false, error: "unavailable" })
})

test("my reports drops junk rows and reads an unknown status as open", () => {
  const got = toMineResult({
    reports: [
      { ref: "a", title: "A", status: "resolved", kind: "bug", updatedAt: "t", issueUrl: "u" },
      { ref: "b", title: "B", status: "weird" },
      { nope: 1 },
    ],
  })
  assert.equal(got.ok, true)
  if (got.ok) {
    assert.deepEqual(got.reports.map((r) => [r.ref, r.status]), [["a", "resolved"], ["b", "open"]])
    assert.equal(got.reports[0]?.issueUrl, "u")
  }
  assert.deepEqual(toMineResult({}), { ok: false, error: "unavailable" })
})

test("a recorder mime loses its codecs", () => {
  assert.equal(baseMime("audio/webm;codecs=opus"), "audio/webm")
  assert.equal(baseMime("Audio/MP4"), "audio/mp4")
})
