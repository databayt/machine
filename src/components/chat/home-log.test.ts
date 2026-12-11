// node --test src/components/chat/home-log.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { EMPTY_LOG, SHOWN_CAP, bumpShown, impressionKey, logItems, readFor, shouldLogShown, parseLog, recordDismiss, recordPick, serializeLog } from "./home-log.ts"

test("parseLog is tolerant", () => {
  assert.deepEqual(parseLog(null, null), EMPTY_LOG)
  assert.deepEqual(parseLog("{not json", "[]"), EMPTY_LOG)
  const l = parseLog('{"a":2,"b":"x"}', '{"picks":{"a":1},"dismissals":{"b":2},"lastDismiss":{"b":99}}')
  assert.deepEqual(l.shown, { a: 2 })
  assert.deepEqual(l.picks, { a: 1 })
})

test("bumpShown counts once per id and caps", () => {
  let l = bumpShown(EMPTY_LOG, ["a", "a", "b"])
  assert.deepEqual(l.shown, { a: 1, b: 1 })
  for (let i = 0; i < 40; i++) l = bumpShown(l, ["a"])
  assert.equal(l.shown.a, SHOWN_CAP)
})

test("logItems carries shown, picks and dismissals to the ranker", () => {
  let l = bumpShown(EMPTY_LOG, ["a", "b"])
  l = recordPick(l, "a")
  l = recordDismiss(l, "b", 1234)
  const items = Object.fromEntries(logItems(l).map((i) => [i.id, i]))
  assert.deepEqual(items.a, { id: "a", shown: 1, picks: 1, dismissals: 0, lastDismissMs: 0 })
  assert.deepEqual(items.b, { id: "b", shown: 1, picks: 0, dismissals: 1, lastDismissMs: 1234 })
})

test("serialize and parse round-trip", () => {
  const l = recordDismiss(recordPick(bumpShown(EMPTY_LOG, ["a"]), "a"), "z", 5)
  const s = serializeLog(l)
  assert.deepEqual(parseLog(s.shown, s.log), l)
})

test("an impression is logged once per order, never for an empty or id-less list", () => {
  assert.equal(shouldLogShown([], undefined), false)
  assert.equal(shouldLogShown(["", ""], undefined), false)
  assert.equal(shouldLogShown(["a", "b", "c"], undefined), true)
  assert.equal(shouldLogShown(["a", "b", "c"], impressionKey(["a", "b", "c"])), false)
  assert.equal(shouldLogShown(["b", "a", "c"], impressionKey(["a", "b", "c"])), true)
  assert.equal(shouldLogShown(["a", "", "c"], impressionKey(["a", "b", "c"])), true)
})

test("the reader's list counts for its department and a box with words", () => {
  const none: string[] = []
  const stored = { dept: "video", items: ["x"] }
  assert.deepEqual(readFor(stored, "video", true, none), ["x"])
  assert.equal(readFor(stored, "video", false, none), none)
  assert.equal(readFor(stored, "sales", true, none), none)
})
