import assert from "node:assert/strict"
import { test } from "node:test"

import { canInnerScroll, keyIsForControl, keyMove, lerpStep, listAsCards, neighbours, nextTarget, scrollBounds, siblingsOf, wheelPixels } from "./story-pure.ts"

const pages = [{ id: "a" }, { id: "b" }, { id: "b1", parent: "b" }, { id: "b2", parent: "b" }, { id: "c" }]

test("siblings and where the foot links lead", () => {
  assert.deepEqual(siblingsOf(pages[0], pages).map((p) => p.id), ["a", "b", "c"])
  assert.equal(neighbours(pages[0], pages).next?.id, "b")
  assert.equal(neighbours(pages[0], pages).prev, null)
  assert.deepEqual([neighbours(pages[2], pages).next?.id, neighbours(pages[2], pages).kind], ["b2", "next"])
  assert.deepEqual([neighbours(pages[3], pages).next?.id, neighbours(pages[3], pages).kind], ["b", "up"])
  assert.deepEqual([neighbours(pages[4], pages).next?.id, neighbours(pages[4], pages).kind], ["a", "first"])
  assert.equal(neighbours({ id: "solo" }, [{ id: "solo" }]).next, null)
})

test("a list is cards only when it is short and its items are short", () => {
  assert.equal(listAsCards(["one", "two", "three"]), true)
  assert.equal(listAsCards(["1", "2", "3", "4", "5"]), false)
  assert.equal(listAsCards(["x".repeat(71)]), false)
  assert.equal(listAsCards([]), false)
})

test("wheel: vertical moves sideways, horizontal and zoom stay native, line and page modes are normalised", () => {
  assert.equal(wheelPixels({ deltaX: 0, deltaY: 100, deltaMode: 0, ctrlKey: false }), 100)
  assert.equal(wheelPixels({ deltaX: 0, deltaY: 3, deltaMode: 1, ctrlKey: false }, 16), 48)
  assert.equal(wheelPixels({ deltaX: 0, deltaY: 1, deltaMode: 2, ctrlKey: false }, 16, 600), 600)
  assert.equal(wheelPixels({ deltaX: 40, deltaY: 5, deltaMode: 0, ctrlKey: false }), null)
  assert.equal(wheelPixels({ deltaX: 0, deltaY: 50, deltaMode: 0, ctrlKey: true }), null)
})

test("targets follow the reading direction and stay in bounds, also in RTL", () => {
  assert.deepEqual(scrollBounds(false, 3000, 1000), [0, 2000])
  assert.deepEqual(scrollBounds(true, 3000, 1000), [-2000, 0])
  assert.equal(nextTarget(0, null, 100, false, [0, 2000]), 125)
  assert.equal(nextTarget(0, 125, 100, false, [0, 2000]), 250)
  assert.equal(nextTarget(0, null, 100, true, [-2000, 0]), -125)
  assert.equal(nextTarget(0, null, -100, true, [-2000, 0]), 0)
  assert.equal(nextTarget(1990, null, 100, false, [0, 2000]), 2000)
})

test("easing approaches and lands", () => {
  assert.equal(lerpStep(0, 100), 20)
  assert.equal(lerpStep(99.7, 100), 100)
  assert.equal(lerpStep(0, -100), -20)
})

test("an inner scroller keeps the wheel until its edge", () => {
  assert.equal(canInnerScroll(0, 300, 40), true)
  assert.equal(canInnerScroll(300, 300, 40), false)
  assert.equal(canInnerScroll(300, 300, -40), true)
  assert.equal(canInnerScroll(0, 300, -40), false)
})

test("keys: down/space/page move on, up back, left/right stay native, a control keeps space and enter", () => {
  assert.deepEqual([" ", "ArrowDown", "PageDown", "ArrowUp", "PageUp", "Home", "End", "ArrowLeft", "x"].map((k) => keyMove(k)), ["next", "next", "next", "prev", "prev", "home", "end", null, null])
  assert.equal(keyMove(" ", true), "prev")
  assert.equal(keyIsForControl(" ", true), true)
  assert.equal(keyIsForControl("ArrowDown", true), false)
  assert.equal(keyIsForControl(" ", false), false)
})
