// node --test src/components/front/row-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import type { LocalState, LocalStatus } from "../ondevice/types.ts"
import { CHOICES, buttonLabel, labelOf, noteOf, shownFor } from "./row-pure.ts"

const st = (state: LocalState, over: Partial<LocalStatus> = {}): LocalStatus => ({ state, percent: 0, done_mb: 0, total_mb: 1500, reason: null, fit_ms: null, ...over })
const LATIN_WORD = /[A-Za-z]{3,}/

test("four choices, each with a word in both languages", () => {
  assert.deepEqual([...CHOICES], ["haiku", "local", "both", "off"])
  assert.deepEqual(CHOICES.map((c) => labelOf(c, false)), ["Haiku", "This computer", "Both", "Off"])
  for (const c of CHOICES) assert.ok(noteOf(c, true).length > 10 && noteOf(c, false).length > 10)
  assert.match(noteOf("local", false), /never leaves this computer/)
})

test("nothing about the download shows unless a local choice is picked", () => {
  for (const m of ["haiku", "off"] as const) assert.deepEqual(shownFor(m, st("none"), false), { line: null, actions: [], percent: null })
  assert.deepEqual(shownFor("local", null, false), { line: null, actions: [], percent: null })
})

test("not downloaded: the size, and a Download button; nothing is started by choosing", () => {
  const s = shownFor("local", st("none"), false)
  assert.match(s.line!, /about 1\.6 GB/)
  assert.deepEqual(s.actions, ["download"])
  assert.match(s.line!, /never to Haiku/, "this computer never falls back to Haiku, and says so")
  assert.match(shownFor("both", st("none"), false).line!, /Haiku reads your messages/)
})

test("downloading, paused, preparing, ready: progress and the buttons that fit", () => {
  assert.deepEqual(shownFor("both", st("downloading", { percent: 42 }), false), { line: "Downloading 42%", actions: ["pause"], percent: 42 })
  assert.deepEqual(shownFor("both", st("paused", { percent: 42 }), false), { line: "Paused 42%", actions: ["resume", "remove"], percent: 42 })
  assert.equal(shownFor("both", st("preparing"), false).actions.length, 0)
  const ready = shownFor("local", st("ready", { fit_ms: 11000 }), false)
  assert.deepEqual(ready.actions, ["remove"])
  assert.match(ready.line!, /Ready.*About 11 seconds a message/)
})

test("too slow says so, for the person to decide: Check again and Remove, never a silent change", () => {
  const s = shownFor("local", st("slow", { reason: "slow", fit_ms: 21000 }), false)
  assert.match(s.line!, /This computer is too slow/)
  assert.deepEqual(s.actions, ["again", "remove"])
  assert.match(shownFor("local", st("slow", { reason: "memory" }), false).line!, /free memory/)
  assert.match(shownFor("both", st("slow", { reason: "slow" }), false).line!, /Haiku reads your messages/)
})

test("each failure is a plain sentence, and a dropped connection can be resumed", () => {
  for (const reason of ["network", "disk_full", "checksum", "occupied", "unpack", "does_not_run", "disk", "no_home", "unknown"]) {
    const s = shownFor("local", st("failed", { reason }), false)
    assert.ok(s.line && s.line.length > 15 && !s.line.includes("_"), `${reason}: ${s.line}`)
  }
  assert.deepEqual(shownFor("local", st("failed", { reason: "network", percent: 30 }), false).actions, ["resume", "remove"])
  assert.deepEqual(shownFor("local", st("failed", { reason: "occupied" }), false).actions, ["remove"])
})

test("Arabic: no Latin word outside an isolate, and every button has a label", () => {
  const states: LocalStatus[] = [st("none"), st("downloading", { percent: 5 }), st("paused", { percent: 5 }), st("preparing"), st("ready", { fit_ms: 9000 }), st("slow", { reason: "slow" }), st("slow", { reason: "memory" }), st("failed", { reason: "network" }), st("failed", { reason: "checksum" }), st("unsupported")]
  for (const mode of ["local", "both"] as const) {
    for (const s of states) {
      const line = shownFor(mode, s, true).line ?? ""
      const bare = line.replace(/⁨[^⁩]*⁩/g, "")
      assert.doesNotMatch(bare, LATIN_WORD, `${mode} ${s.state}: ${line}`)
    }
  }
  for (const a of ["download", "pause", "resume", "remove", "again"] as const) assert.ok(buttonLabel[a].ar && buttonLabel[a].en)
  assert.match(shownFor("both", st("none"), true).line!, /⁨Haiku⁩/)
})
