import assert from "node:assert/strict"
import { test } from "node:test"

import { archivable, BATCH, chunk, distinct, filterItems, formatOf, indexAtPoint, NO_FILTER, planDrop, planSpread, planToDate, readsRtl, spreadTimes, typeOf } from "./queue-manager-pure.ts"
import { mergeQueue } from "./queue-pure.ts"
import type { AnsweredDraft, QueuedVariant } from "./types.ts"

const NOW = new Date("2026-12-08T12:00:00Z").getTime()
const day = (n: number, h = 20) => new Date(Date.UTC(2026, 11, 8 + n, h, 30)).toISOString()
const v = (id: string, kind: QueuedVariant["kind"], when: string, o: Partial<QueuedVariant> = {}): QueuedVariant => ({ id, kind, brand: "balqalam", channel: "facebook", text: id, mediaUrls: [], when, ...o })
const d = (id: string, o: Partial<AnsweredDraft> = {}): AnsweredDraft => ({ id, brand: "balqalam", brief: "b", ar: `ar-${id}`, en: "", mediaUrls: [], requestedBy: null, turn: 1, instruction: null, createdAt: "2026-12-01T00:00:00Z", answeredAt: "2026-12-02T00:00:00Z", slot: null, feature: null, ...o })
const ids = (l: { id: string }[]) => l.map((x) => x.id)

const list = () =>
  mergeQueue([d("w", { plannedFor: day(2), mediaUrls: ["https://x/a.png", "https://x/b.png"] })], [v("a", "scheduled", day(1), { mediaUrls: ["https://x/a.mp4"] }), v("b", "scheduled", day(3), { channel: "instagram", brand: "mkan" }), v("c", "scheduled", day(4)), v("lock", "scheduled", day(5), { locked: true }), v("pub", "published", day(-1)), v("fail", "failed", day(1), { error: "x" })])

test("the media decides the type and the Post tab's format", () => {
  assert.equal(typeOf({ mediaUrls: [] }), "text")
  assert.equal(typeOf({ mediaUrls: ["a.png", "b.mov"] }), "video")
  assert.equal(typeOf({ mediaUrls: ["a.png"] }), "image")
  assert.deepEqual([[], ["a.png"], ["a.png", "b.png"], ["a.mp4?x=1"]].map(formatOf), ["text", "image", "gallery", "video"])
})

test("filters combine; a draft has no platform; the order is kept", () => {
  const l = list()
  assert.deepEqual(ids(filterItems(l, NO_FILTER)), ids(l))
  assert.deepEqual(ids(filterItems(l, { ...NO_FILTER, channel: "facebook" })).sort(), ["a", "c", "fail", "lock", "pub"])
  assert.deepEqual(ids(filterItems(l, { ...NO_FILTER, brand: "mkan" })), ["b"])
  assert.deepEqual(ids(filterItems(l, { ...NO_FILTER, state: "waiting" })), ["w"])
  assert.deepEqual(ids(filterItems(l, { ...NO_FILTER, type: "video", state: "scheduled" })), ["a"])
  assert.deepEqual(distinct(l, (x) => x.channel).sort(), ["facebook", "instagram"])
})

test("spread: the selection in list order takes start, start+every, ...; only changed posts are sent", () => {
  const l = list()
  const start = Date.UTC(2026, 11, 20, 20, 30)
  const every = 86_400_000
  const p = planSpread(l, new Set(["v:a", "d:w", "v:c"]), start, every, NOW)
  assert.equal(p.refused, null)
  assert.deepEqual(p.moves.map((m) => [m.id, m.kind, m.at]), [
    ["a", "scheduled", new Date(start).toISOString()],
    ["w", "draft", new Date(start + every).toISOString()],
    ["c", "scheduled", new Date(start + 2 * every).toISOString()],
  ])
  assert.deepEqual(p.moves[0]?.from, day(1), "from is the time it was read at")
  // a post already on its slot is not sent again
  const again = planSpread(l, new Set(["v:a"]), new Date(day(1)).getTime(), every, NOW)
  assert.deepEqual(again.moves, [])
})

test("spread: the locked, the sent and the failed are skipped; a start too soon or a bad interval plans nothing", () => {
  const l = list()
  const p = planSpread(l, new Set(["v:lock", "v:pub", "v:fail", "v:a"]), Date.UTC(2026, 11, 20), 3_600_000, NOW)
  assert.deepEqual(ids(p.skipped).sort(), ["fail", "lock", "pub"])
  assert.deepEqual(ids(p.moves), ["a"])
  assert.equal(planSpread(l, new Set(["v:a"]), NOW + 60_000, 3_600_000, NOW).refused, "past")
  assert.equal(planSpread(l, new Set(["v:a"]), Date.UTC(2026, 11, 20), 0, NOW).refused, "interval")
  assert.deepEqual(spreadTimes(3, 10, 5), [10, 15, 20])
  assert.deepEqual(spreadTimes(-1, 10, 5), [])
})

test("move to a date keeps each post's time of day", () => {
  const l = list()
  const p = planToDate(l, new Set(["v:a", "v:c"]), "2026-12-25", NOW)
  assert.equal(p.refused, null)
  assert.equal(p.moves.length, 2)
  for (const m of p.moves) {
    const was = new Date(l.find((x) => x.id === m.id)?.when as string)
    const now = new Date(m.at)
    assert.deepEqual([now.getFullYear(), now.getMonth(), now.getDate()], [2026, 11, 25])
    assert.deepEqual([now.getHours(), now.getMinutes()], [was.getHours(), was.getMinutes()])
  }
  assert.equal(planToDate(l, new Set(["v:a"]), "2026-12-01", NOW).refused, "past")
  assert.equal(planToDate(l, new Set(["v:a"]), "soon", NOW).refused, "past")
})

test("a drop onto another post uses the Queue's rule; onto nothing is nothing", () => {
  const l = list()
  assert.deepEqual(ids(planDrop(l, "v:c", "v:a", NOW).map((m) => ({ id: m.id }))).includes("c"), true)
  assert.deepEqual(planDrop(l, "v:c", "v:missing", NOW), [])
  assert.deepEqual(planDrop(l, "v:lock", "v:a", NOW), [])
})

test("who may be archived, and the batches of fifty", () => {
  const l = list()
  assert.deepEqual(ids(l.filter(archivable)).sort(), ["a", "b", "c", "fail"])
  assert.equal(archivable(l.find((x) => x.id === "w")!), false, "a waiting draft is already a draft")
  const out = chunk(Array.from({ length: 120 }, (_, i) => i))
  assert.deepEqual(out.map((c) => c.length), [BATCH, BATCH, 20])
  assert.deepEqual(chunk([]), [])
})

test("the box nearest a point, in a grid of two rows", () => {
  const r = (left: number, top: number) => ({ left, right: left + 10, top, bottom: top + 10 })
  const rects = [r(0, 0), r(20, 0), r(0, 20), r(20, 20)]
  assert.equal(indexAtPoint(rects, 22, 3), 1)
  assert.equal(indexAtPoint(rects, 3, 24), 2)
  assert.equal(indexAtPoint(rects, 100, 100), 3)
  assert.equal(indexAtPoint([], 1, 1), -1)
})

test("readsRtl: most posts in Arabic letters flip the list; English or empty does not", () => {
  assert.equal(readsRtl(["العمل المكرر", "كتابة التعليمات", "Claude Code"]), true)
  assert.equal(readsRtl(["hello", "world", "العمل"]), false)
  assert.equal(readsRtl([]), false)
  assert.equal(readsRtl(["", "123"]), false)
})
