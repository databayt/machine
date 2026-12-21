import assert from "node:assert/strict"
import { test } from "node:test"

import { freshPart, runningShells, shellsText } from "./pure.ts"

const b = (s: string) => new TextEncoder().encode(s)
const t = (u: Uint8Array) => new TextDecoder().decode(u)

test("a chunk after the replay is written whole", () => {
  const r = freshPart({ end: 11, data: "" }, b("world"), 6)
  assert.equal(t(r!.bytes), "world")
  assert.equal(r!.seen, 11)
})

test("a chunk the replay already covered is skipped", () => {
  assert.equal(freshPart({ end: 6, data: "" }, b("hello "), 6), null)
  assert.equal(freshPart({ end: 3, data: "" }, b("abc"), 6), null)
})

test("a chunk that straddles the replay is cut to its new tail", () => {
  const r = freshPart({ end: 11, data: "" }, b("lo world"), 6)
  assert.equal(t(r!.bytes), "world")
  assert.equal(r!.seen, 11)
})

import { laneDriver, safeOrigin, workerChats, workerSessions } from "./pure.ts"

const info = (id: string, lane: string, extra = {}) => ({ id, name: id, lane, cwd: "/", created_at: 0, alive: true, ...extra })
const chat = (id: string, driver: string, updated_at: number) => ({ id, title: id, department: "tech", repo: null, driver, created_at: 0, updated_at }) as never

test("a launcher letter is its driver", () => {
  assert.equal(laneDriver("c"), "claude")
  assert.equal(laneDriver("x"), "codex")
  assert.equal(laneDriver("a"), "agy")
  assert.equal(laneDriver("o"), "opencode")
  assert.equal(laneDriver("h"), "hermes")
  assert.equal(laneDriver("f"), "free")
  assert.equal(laneDriver("local"), null)
})

test("a worker's terminals are the sessions on its lane", () => {
  const list = [info("1", "c"), info("2", "x"), info("3", "c", { origin: "s1" })]
  assert.deepEqual(workerSessions(list, "c").map((s) => s.id), ["1", "3"])
  assert.deepEqual(workerSessions(list, "o"), [])
})

test("a worker's chats: its driver only, newest first, at most eight", () => {
  const all = [chat("old", "codex", 1), chat("kun", "claude", 5), chat("new", "codex", 9), ...Array.from({ length: 10 }, (_, i) => chat(`c${i}`, "codex", 100 + i))]
  const got = workerChats(all, "x")
  assert.equal(got.length, 8)
  assert.equal(got[0].id, "c9")
  assert.ok(got.every((c) => c.driver === "codex"))
  assert.deepEqual(workerChats(all, "c").map((c) => c.id), ["kun"])
  assert.deepEqual(workerChats(all, "local"), [])
})

test("an origin is passed on only when Rust would take it", () => {
  assert.equal(safeOrigin("3f2a-9b"), "3f2a-9b")
  assert.equal(safeOrigin("bad id"), undefined)
  assert.equal(safeOrigin("x".repeat(129)), undefined)
  assert.equal(safeOrigin(null), undefined)
})

test("the shell count leaves out ended terminals and is worded per language", () => {
  assert.equal(runningShells([{ alive: true }, { alive: false }, { alive: true }]), 2)
  assert.deepEqual([1, 4].map((n) => shellsText(n, false)), ["1 shell", "4 shells"])
  assert.deepEqual([1, 2, 4, 11].map((n) => shellsText(n, true)), ["طرفية واحدة", "طرفيتان", "4 طرفيات", "11 طرفية"])
})
