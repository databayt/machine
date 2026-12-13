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
    onStart: (s) => log.push(`start:${s?.text}@${s?.start}`),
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

test("held while the last clip is transcribed: the space comes back out, then it records", () => {
  const log: string[] = []
  let fire: (() => void) | null = null
  let busy = true
  const hold = createHold({
    onStart: (s) => log.push(`start:${s?.text ?? "-"}`),
    onRelease: () => log.push("release"),
    idle: () => !busy,
    onBusy: (s) => log.push(`untype:${s.text}`),
    later: (fn) => {
      fire = fn
      return () => {
        fire = null
      }
    },
  })
  const elapse = () => {
    const fn = fire as (() => void) | null
    fire = null
    fn?.()
  }
  hold.down(SPACE, () => BOX)
  elapse()
  assert.equal(hold.down(REPEAT, () => BOX), true)
  elapse()
  busy = false
  elapse()
  hold.release()
  assert.deepEqual(log, ["untype:fix the", "start:-", "release"])
})

test("released before the wait ends: nothing starts and nothing stops", () => {
  const log: string[] = []
  let fire: (() => void) | null = null
  const hold = createHold({
    onStart: () => log.push("start"),
    onRelease: () => log.push("release"),
    idle: () => false,
    later: (fn) => {
      fire = fn
      return () => {
        fire = null
      }
    },
  })
  hold.down(SPACE, () => BOX)
  const first = fire as (() => void) | null
  first?.()
  hold.release()
  assert.equal(fire, null)
  assert.deepEqual(log, [])
})

function armed() {
  const log: string[] = []
  const due: { fn: () => void; ms: number }[] = []
  const hold = createHold({
    onStart: () => log.push("start"),
    onRelease: () => log.push("release"),
    onArm: () => log.push("arm"),
    onDisarm: () => log.push("disarm"),
    later: (fn, ms) => {
      const t = { fn, ms }
      due.push(t)
      return () => {
        const i = due.indexOf(t)
        if (i >= 0) due.splice(i, 1)
      }
    },
  })
  const elapse = () => {
    const t = due.shift()
    t?.fn()
    return t?.ms
  }
  return { log, hold, elapse }
}

test("the microphone arms at 150 ms and talking starts at 450", () => {
  const r = armed()
  r.hold.down(SPACE, () => BOX)
  assert.equal(r.elapse(), 150)
  assert.equal(r.elapse(), 300)
  r.hold.release()
  assert.deepEqual(r.log, ["arm", "start", "release"])
})

test("a tap never opens the microphone", () => {
  const r = armed()
  r.hold.down(SPACE, () => BOX)
  r.hold.release()
  r.elapse()
  assert.deepEqual(r.log, [])
})

test("released or typed over after arming: that recording is thrown away", () => {
  for (const end of ["release", "letter"]) {
    const r = armed()
    r.hold.down(SPACE, () => BOX)
    r.elapse()
    if (end === "release") r.hold.release()
    else r.hold.down(LETTER, () => BOX)
    r.elapse()
    assert.deepEqual(r.log, ["arm", "disarm"])
  }
})
