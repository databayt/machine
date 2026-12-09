import assert from "node:assert/strict"
import { test } from "node:test"

import { leaseKeeper, liveKey } from "./live-lease.ts"

function rig() {
  const calls: boolean[] = []
  const timers = new Map<number, () => void>()
  let n = 0
  const deps = {
    watch: (on: boolean) => {
      calls.push(on)
    },
    setInterval: (fn: () => void) => {
      timers.set(++n, fn)
      return n
    },
    clearInterval: (id: unknown) => void timers.delete(id as number),
  }
  const tick = () => timers.forEach((f) => f())
  return { calls, timers, deps, tick }
}

test("visible start: watch(true) at once and on every renewal", () => {
  const r = rig()
  leaseKeeper(r.deps, 1000, true)
  r.tick()
  r.tick()
  assert.deepEqual(r.calls, [true, true, true])
})

test("hidden start: nothing until visible", () => {
  const r = rig()
  const l = leaseKeeper(r.deps, 1000, false)
  assert.deepEqual(r.calls, [])
  assert.equal(r.timers.size, 0)
  l.visible(true)
  assert.deepEqual(r.calls, [true])
  assert.equal(r.timers.size, 1)
})

test("hidden: watch(false) once and no more renewals; visible again: watch(true)", () => {
  const r = rig()
  const l = leaseKeeper(r.deps, 1000, true)
  l.visible(false)
  l.visible(false)
  r.tick()
  assert.deepEqual(r.calls, [true, false])
  assert.equal(r.timers.size, 0)
  l.visible(true)
  assert.deepEqual(r.calls, [true, false, true])
})

test("repeated visible does not stack timers or calls", () => {
  const r = rig()
  const l = leaseKeeper(r.deps, 1000, true)
  l.visible(true)
  assert.deepEqual(r.calls, [true])
  assert.equal(r.timers.size, 1)
})

test("dispose ends the lease once and later visibility is ignored", () => {
  const r = rig()
  const l = leaseKeeper(r.deps, 1000, true)
  l.dispose()
  l.dispose()
  l.visible(true)
  assert.deepEqual(r.calls, [true, false])
  assert.equal(r.timers.size, 0)
})

test("a failing watch does not throw", async () => {
  const r = rig()
  r.deps.watch = () => Promise.reject(new Error("no"))
  const l = leaseKeeper(r.deps, 1000, true)
  l.visible(false)
  l.dispose()
  await new Promise((res) => setTimeout(res, 0))
})

test("liveKey escapes like the Rust key", () => {
  assert.equal(liveKey("issues", "tech", "kun"), "issues/tech/kun")
  assert.equal(liveKey("issues", "tech", ""), "issues/tech/")
  assert.equal(liveKey("issues", "a.b"), "issues/a_2e_b")
  assert.equal(liveKey("issues", "a_b"), "issues/a__b")
})
