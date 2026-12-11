// node --test src/components/chat/home-log.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { EMPTY_LOG, migrateIds, SHOWN_CAP, bumpShown, impressionKey, logItems, readFor, shouldLogShown, parseLog, recordDismiss, recordPick, serializeLog } from "./home-log.ts"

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
  assert.deepEqual(items.a, { id: "a", shown: 1, picks: 1, dismissals: 0, lastDismissMs: 0, picksHere: 1, lastPickMs: 0 })
  assert.deepEqual(items.b, { id: "b", shown: 1, picks: 0, dismissals: 1, lastDismissMs: 1234, picksHere: 0, lastPickMs: 0 })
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

test("recordPick with a context counts it here and remembers when", () => {
  let l = recordPick(EMPTY_LOG, "q", 1000, "kun", "web")
  l = recordPick(l, "q", 2000, "kun", "web")
  l = recordPick(l, "q", 3000, "hogwarts", "")
  assert.equal(l.picks.q, 3)
  assert.equal(l.lastPick.q, 3000)
  const at = (repo: string, sub: string) => logItems(l, repo, sub).find((i) => i.id === "q")!
  assert.equal(at("kun", "web").picksHere, 2)
  assert.equal(at("hogwarts", "").picksHere, 1)
  assert.equal(at("kun", "api").picksHere, 0)
  assert.equal(at("kun", "web").lastPickMs, 3000)
})

test("migrateIds merges the old id into the new one and is idempotent", () => {
  let l = recordPick(recordPick(EMPTY_LOG, "quick.tech.0", 1000, "kun", "web"), "quick.tech.0", 5000, "kun", "web")
  l = recordPick(l, "new.id", 3000, "kun", "web")
  l = bumpShown(l, ["quick.tech.0", "new.id"])
  l = recordDismiss(l, "quick.tech.0", 9)
  const once = migrateIds(l, { "quick.tech.0": "new.id" })
  assert.equal(once.picks["quick.tech.0"], undefined)
  assert.equal(once.picks["new.id"], 3)
  assert.equal(once.lastPick["new.id"], 5000)
  assert.equal(once.picksIn["new.id|kun|web"], 3)
  assert.equal(once.picksIn["quick.tech.0|kun|web"], undefined)
  assert.equal(once.shown["new.id"], 2)
  assert.equal(once.dismissals["new.id"], 1)
  assert.deepEqual(Object.keys(once.shown), ["new.id"])
  assert.equal(migrateIds(once, { "quick.tech.0": "new.id" }), once)
  assert.deepEqual(migrateIds(once, { "quick.tech.0": "new.id" }), once)
})

test("parseLog tolerates data stored before picksIn and lastPick, and the new fields round-trip", () => {
  const old = parseLog("{}", '{"picks":{"a":2}}')
  assert.deepEqual(old.picksIn, {})
  assert.deepEqual(old.lastPick, {})
  assert.equal(logItems(old, "kun", "web")[0]!.picksHere, 0)
  const l = recordPick(EMPTY_LOG, "a", 7, "kun", "web")
  const s = serializeLog(l)
  assert.deepEqual(parseLog(s.shown, s.log), l)
})
