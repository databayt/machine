import assert from "node:assert/strict"
import { test } from "node:test"

import { createHold, type Snapshot } from "./hold-pure.ts"

const SPACE = { space: true, modified: false, repeat: false }
const REPEAT = { space: true, modified: false, repeat: true }
const LETTER = { space: false, modified: false, repeat: false }
const BOX: Snapshot = { text: "fix the", start: 7, end: 7 }

function rig(before: Snapshot | null = BOX) {
  const log: string[] = []
  let fire: (() => void) | null = null
  const hold = createHold({
    onStart: (s) => log.push(`start:${s.text}@${s.start}`),
    onRelease: () => log.push("release"),
    later: (fn) => {
      fire = fn
      return () => {
        fire = null
      }
    },
  })
  return {
    log,
    hold,
    before: () => before,
    elapse: () => {
      const fn = fire
      fire = null
      fn?.()
    },
  }
}

test("a tap types a space and records nothing", () => {
  const r = rig()
  assert.equal(r.hold.down(SPACE, r.before), false)
  r.hold.release()
  r.elapse()
  assert.deepEqual(r.log, [])
})

test("a hold records until release, and its repeats type nothing", () => {
  const r = rig()
  assert.equal(r.hold.down(SPACE, r.before), false)
  assert.equal(r.hold.down(REPEAT, r.before), true)
  r.elapse()
  assert.equal(r.hold.down(REPEAT, r.before), true)
  r.hold.release()
  assert.deepEqual(r.log, ["start:fix the@7", "release"])
})

test("the next letter before the delay means it was typing", () => {
  const r = rig()
  r.hold.down(SPACE, r.before)
  assert.equal(r.hold.down(LETTER, r.before), false)
  r.elapse()
  r.hold.release()
  assert.deepEqual(r.log, [])
})

test("a letter while recording does not stop it", () => {
  const r = rig()
  r.hold.down(SPACE, r.before)
  r.elapse()
  r.hold.down(LETTER, r.before)
  r.hold.release()
  assert.deepEqual(r.log, ["start:fix the@7", "release"])
})

test("a modified or repeated Space never arms", () => {
  const r = rig()
  r.hold.down({ ...SPACE, modified: true }, r.before)
  r.hold.down(REPEAT, r.before)
  r.elapse()
  assert.deepEqual(r.log, [])
})

test("where talking is not possible Space stays an ordinary key", () => {
  const r = rig(null)
  assert.equal(r.hold.down(SPACE, r.before), false)
  assert.equal(r.hold.down(REPEAT, r.before), false)
  r.elapse()
  assert.deepEqual(r.log, [])
})

test("reset after Esc: the release that follows stops nothing", () => {
  const r = rig()
  r.hold.down(SPACE, r.before)
  r.elapse()
  r.hold.reset()
  r.hold.release()
  assert.deepEqual(r.log, ["start:fix the@7"])
})
