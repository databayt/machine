import assert from "node:assert/strict"
import { test } from "node:test"

import { ago, closedAs, issueAt, role, stateOf } from "./issue-page-pure.ts"

test("issueAt: only an issue of the org", () => {
  assert.deepEqual(issueAt("https://github.com/databayt/kun/issues/214"), { repo: "kun", number: 214 })
  assert.deepEqual(issueAt("https://github.com/databayt/kun/issues/214#issuecomment-9"), { repo: "kun", number: 214 })
  for (const no of ["https://github.com/databayt/kun/pull/2", "https://github.com/other/kun/issues/2", "https://github.com/databayt/kun/issues/0", "https://github.com/databayt/kun/issues", "http://github.com/databayt/kun/issues/1", "", null, undefined])
    assert.equal(issueAt(no), null)
})

test("ago: GitHub's short times, then the day", () => {
  const now = Date.parse("2026-12-15T12:00:00Z")
  const at = (iso: string) => ago(iso, now)
  assert.equal(at("2026-12-15T11:59:30Z"), "now")
  assert.equal(at("2026-12-15T11:30:00Z"), "30m ago")
  assert.equal(at("2026-12-15T02:00:00Z"), "10h ago")
  assert.equal(at("2026-12-11T12:00:00Z"), "4d ago")
  assert.equal(at("2026-12-02T04:11:38Z"), "2w ago")
  assert.equal(at("2026-12-01T12:00:00Z"), "2w ago")
  assert.equal(at("2026-11-03T12:00:00Z"), "on Nov 3")
  assert.equal(at("2025-11-03T12:00:00Z"), "on Nov 3, 2025")
  assert.equal(at("x"), "")
})

test("words: role, state, closing", () => {
  assert.equal(role("MEMBER"), "Member")
  assert.equal(role("NONE"), null)
  assert.deepEqual(stateOf(true, ""), { state: "open", word: "Open" })
  assert.deepEqual(stateOf(false, "NOT_PLANNED"), { state: "dropped", word: "Not planned" })
  assert.deepEqual(stateOf(false, "COMPLETED"), { state: "done", word: "Closed" })
  assert.equal(closedAs("NOT_PLANNED"), "closed this as not planned")
  assert.equal(closedAs(""), "closed this")
})
