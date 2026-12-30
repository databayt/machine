import assert from "node:assert/strict"
import { test } from "node:test"

import { applyMoves, arrayMove, clampIndex, indexAtX, isMovable, itemOfDraft, keyTarget, mergeQueue, planMove, sortItems, startIndex, stepDelta, canEditText, stateTone } from "./queue-pure.ts"
import type { AnsweredDraft, QueueItem, QueuedVariant } from "./types.ts"

const NOW = new Date("2026-12-08T12:00:00Z").getTime()
const day = (n: number, h = 20) => new Date(Date.UTC(2026, 11, 8 + n, h, 30)).toISOString()
const v = (id: string, kind: QueuedVariant["kind"], when: string, o: Partial<QueuedVariant> = {}): QueuedVariant => ({ id, kind, brand: "balqalam", channel: "facebook", text: id, mediaUrls: [], when, ...o })
const d = (id: string, o: Partial<AnsweredDraft> = {}): AnsweredDraft => ({ id, brand: "balqalam", brief: "b", ar: `ar-${id}`, en: "", mediaUrls: [], requestedBy: null, turn: 1, instruction: null, createdAt: "2026-12-01T00:00:00Z", answeredAt: "2026-12-02T00:00:00Z", slot: null, feature: null, ...o })
const ids = (l: QueueItem[]) => l.map((x) => x.id)

test("the order: failed first, the timeline by date (scheduled, sending, dated waiting), undated waiting, published newest first", () => {
  const list = mergeQueue(
    [d("w-undated"), d("w-dated", { plannedFor: day(2) }), d("w-undated-old", { answeredAt: "2026-11-01T00:00:00Z" })],
    [v("pub-old", "published", day(-5)), v("s3", "scheduled", day(3)), v("fail", "failed", day(-1), { error: "token" }), v("pub-new", "published", day(-1)), v("s1", "scheduled", day(1)), v("send", "sending", day(0))],
  )
  assert.deepEqual(ids(list), ["fail", "send", "s1", "w-dated", "s3", "w-undated", "w-undated-old", "pub-new", "pub-old"])
})

test("an older kun: no error, url or locked, and only two kinds", () => {
  const [x] = mergeQueue([], [v("a", "scheduled", day(1))])
  assert.deepEqual([x?.error, x?.url, x?.locked], [null, null, false])
  assert.equal(itemOfDraft(d("e", { ar: " ", en: "" })), null, "a draft with no words is not a post")
  assert.equal(itemOfDraft(d("e", { ar: "", en: "hi" }))?.lang, "en")
})

test("who may move: future-dated, unlocked, scheduled or a dated waiting draft, at least two minutes ahead", () => {
  const items = mergeQueue([d("w", { plannedFor: day(1) }), d("w0")], [v("s", "scheduled", day(1)), v("lock", "scheduled", day(1), { locked: true }), v("past", "scheduled", day(-1)), v("soon", "scheduled", new Date(NOW + 60_000).toISOString()), v("pub", "published", day(1)), v("fail", "failed", day(1))])
  const movable = items.filter((x) => isMovable(x, NOW)).map((x) => x.id).sort()
  assert.deepEqual(movable, ["s", "w"])
})

const queue = () => mergeQueue([d("w", { plannedFor: day(2) })], [v("a", "scheduled", day(1)), v("b", "scheduled", day(3)), v("c", "scheduled", day(4)), v("other", "scheduled", day(2), { brand: "kun" }), v("pub", "published", day(-1))])

test("a drag keeps the dates and moves the posts between them; only what changed is returned, with from and at", () => {
  const list = queue()
  assert.deepEqual(ids(list), ["a", "other", "w", "b", "c", "pub"].map((x) => x))
  // c dropped at the front: the dates stay in their order (1, 2, 3, 4), the posts shift.
  const moves = planMove(list, "v:c", 0, NOW)
  assert.deepEqual(moves.map((m) => [m.id, m.kind, m.from, m.at]), [
    ["c", "scheduled", day(4), day(1)],
    ["a", "scheduled", day(1), day(2)],
    ["w", "draft", day(2), day(3)],
    ["b", "scheduled", day(3), day(4)],
  ])
  assert.ok(!moves.some((m) => m.id === "other"), "another brand's post is untouched")
  assert.deepEqual(planMove(list, "v:a", 0, NOW), [], "dropped where it was")
  // two neighbours swap: only two posts change
  assert.deepEqual(planMove(list, "v:b", 2, NOW).map((m) => m.id).sort(), ["b", "w"])
  // a drag never approves: a draft moves as kind "draft" and nothing more
  assert.ok(planMove(list, "d:w", 0, NOW).every((m) => m.kind === "draft" || m.kind === "scheduled"))
})

test("a drag that is not allowed returns nothing", () => {
  const list = mergeQueue([], [v("a", "scheduled", day(1)), v("lock", "scheduled", day(2), { locked: true }), v("pub", "published", day(-1)), v("fail", "failed", day(1))])
  assert.deepEqual(planMove(list, "v:lock", 0, NOW), [])
  assert.deepEqual(planMove(list, "v:pub", 0, NOW), [])
  assert.deepEqual(planMove(list, "v:fail", 0, NOW), [])
  assert.deepEqual(planMove(list, "v:missing", 0, NOW), [])
  assert.deepEqual(planMove(list, "v:a", 9, NOW), [], "the only movable post of its brand has nowhere to go")
})

test("dropping on another brand's thumb only reorders its own brand", () => {
  const list = queue()
  const to = list.findIndex((x) => x.id === "other")
  const moves = planMove(list, "v:b", to, NOW)
  assert.ok(moves.every((m) => m.id !== "other"))
})

test("the optimistic view re-sorts, and a locked neighbour is skipped by the keyboard", () => {
  const list = queue()
  const next = sortItems(applyMoves(list, planMove(list, "v:c", 0, NOW)))
  assert.deepEqual(ids(next.filter((x) => x.brand === "balqalam" && x.state !== "published")), ["c", "a", "w", "b"])
  assert.equal(keyTarget(list, "v:a", 1, NOW), list.findIndex((x) => x.id === "w"), "the next of its brand, past the other brand's post")
  assert.equal(keyTarget(list, "v:a", -1, NOW), null)
  assert.equal(keyTarget(list, "v:pub", 1, NOW), null)
  assert.deepEqual(arrayMove([1, 2, 3], 0, 2), [2, 3, 1])
  assert.deepEqual(arrayMove([1, 2, 3], 9, 0), [1, 2, 3])
})

test("direction: the arrows follow the row, and a drop reads the boxes' own places", () => {
  assert.equal(stepDelta("ArrowRight", false), 1)
  assert.equal(stepDelta("ArrowLeft", false), -1)
  assert.equal(stepDelta("ArrowRight", true), -1, "in Arabic the first post is on the right")
  assert.equal(stepDelta("ArrowLeft", true), 1)
  assert.equal(stepDelta("ArrowUp", true), 0)
  const ltr = [{ left: 0, right: 50 }, { left: 56, right: 106 }, { left: 112, right: 162 }]
  const rtl = [{ left: 112, right: 162 }, { left: 56, right: 106 }, { left: 0, right: 50 }]
  assert.equal(indexAtX(ltr, 130), 2)
  assert.equal(indexAtX(rtl, 130), 0, "the same pointer is the first post when the row runs right to left")
  assert.equal(indexAtX(ltr, 53), 0, "between two boxes: the nearer")
  assert.equal(indexAtX(ltr, -40), 0)
  assert.equal(indexAtX(ltr, 900), 2)
  assert.equal(indexAtX([], 5), -1)
  assert.equal(clampIndex(-1, 3), 0)
  assert.equal(clampIndex(5, 3), 2)
})

test("a paused post is editable, never movable by drag, and listed on the timeline", () => {
  const list = mergeQueue([], [v("p", "paused", day(1)), v("s", "scheduled", day(2))])
  assert.deepEqual(ids(list), ["p", "s"])
  const paused = list[0] as QueueItem
  assert.equal(paused.state, "paused")
  assert.equal(canEditText(paused), true)
  assert.equal(isMovable(paused, NOW), false)
  assert.equal(stateTone("paused"), "muted")
})

test("the queue opens on today's post: a failed or missed one is behind it, a published one never", () => {
  // Local times: "today" is the person's own day, whatever zone the test runs in.
  const at = (n: number, h: number) => new Date(2026, 11, 30 + n, h, 30).toISOString()
  const now = new Date(2026, 11, 30, 21, 53).getTime()
  const old = [v("fail", "failed", at(-21, 20)), v("late", "scheduled", at(-6, 20)), v("pub", "published", at(0, 9))]
  const open = (drafts: AnsweredDraft[], variants: QueuedVariant[]) => {
    const list = mergeQueue(drafts, variants)
    return list[startIndex(list, now)]?.id
  }
  assert.equal(open([d("today", { plannedFor: at(0, 20) }), d("undated")], [...old, v("next", "scheduled", at(1, 20))]), "today", "today's post, though its hour has passed")
  assert.equal(open([d("undated")], [...old, v("next", "scheduled", at(1, 20))]), "next")
  assert.equal(open([d("undated"), d("later", { plannedFor: at(-2, 20) })], old), "later", "nothing ahead: the last missed one")
  assert.equal(open([d("undated")], []), "undated")
  assert.equal(startIndex([], now), 0)
})
