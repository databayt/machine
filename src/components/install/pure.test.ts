import assert from "node:assert/strict"
import { test } from "node:test"

import { fraction, launchTarget, needsPerson, needsPick, phaseRank, readyBrains, rows, shouldAutoStart } from "./pure.ts"
import type { InstallSnapshot, Item } from "./types.ts"

const snap = (over: Partial<InstallSnapshot> = {}): InstallSnapshot => ({
  running: false,
  stage: "idle",
  phase: "",
  label: "",
  phases: [],
  items: [],
  touches: 0,
  code: null,
  login: null,
  org: null,
  tasks: [],
  auth: null,
  brain: [],
  pick: null,
  resume: false,
  failure: null,
  ...over,
})

test("no catalog on this computer leads to Install, not Settings", () => {
  assert.equal(launchTarget({ catalogFound: false }), "install")
  assert.equal(launchTarget({ catalogFound: false, level: "red" }), "install")
  assert.equal(launchTarget({ catalogFound: true, level: "red" }), "settings")
  assert.equal(launchTarget({ catalogFound: true, level: "green" }), null)
  assert.equal(launchTarget({ catalogFound: true }), null)
})

const item = (id: string, phase: string, ok = true, over: Partial<Item> = {}): Item => ({ id, ok, message: null, phase, repair: null, ...over })

test("the person is asked first; a restart carries on by itself, a failure waits for Try again", () => {
  assert.equal(needsPick(snap(), false), true)
  assert.equal(needsPick(snap(), true), false)
  assert.equal(needsPick(null, false), false)
  assert.equal(needsPick(snap({ running: true, stage: "fetching" }), false), false)
  assert.equal(needsPick(snap({ resume: true, pick: "claude" }), false), false)
  assert.equal(needsPick(snap({ stage: "failed", failure: "x", pick: "codex" }), false), false)

  assert.equal(shouldAutoStart(snap({ resume: true, pick: "claude" }), false), true)
  assert.equal(shouldAutoStart(snap({ resume: true, pick: "claude" }), true), false)
  assert.equal(shouldAutoStart(snap(), false), false, "no saved answer: ask, never start")
  assert.equal(shouldAutoStart(null, false), false)
  assert.equal(shouldAutoStart(snap({ running: true, stage: "bootstrap", resume: true, pick: "none" }), false), false)
  assert.equal(shouldAutoStart(snap({ stage: "failed", failure: "x", pick: "none" }), false), false)
  assert.equal(shouldAutoStart(snap({ stage: "done" }), false), false)
})

test("rows follow the phase order, then the order steps finished, and say what the repair did", () => {
  const s = snap({
    stage: "bootstrap",
    items: [
      item("brew", "foundation"),
      item("brain.codex", "brain", false, { message: "timed out" }),
      item("clt", "privileged"),
      item("gh", "foundation", false, { message: "boom", repair: { kind: "fixing" } }),
      item("node", "foundation", true, { repair: { kind: "fixed" } }),
      item("git", "foundation", false, { message: "boom", repair: { kind: "gave", message: "no network" } }),
      item("odd", "mystery"),
    ],
  })
  assert.deepEqual(rows(s).map((r) => r.id), ["brain.codex", "clt", "brew", "gh", "node", "git", "odd"])
  const by = Object.fromEntries(rows(s).map((r) => [r.id, r]))
  assert.equal(by.gh.state, "fixing")
  assert.equal(by.node.state, "fixed")
  assert.equal(by.git.state, "fail")
  assert.equal(by.git.message, "no network", "the brain's last line replaces the script's")
  assert.equal(by["brain.codex"].message, "timed out")
  assert.equal(by.brew.state, "ok")
  assert.ok(phaseRank("brain") < phaseRank("privileged") && phaseRank("kun") < phaseRank("nope"))
})

test("the bar follows the furthest phase, and the ready AI helpers keep a stable order", () => {
  const at = (phase: string) => snap({ stage: "bootstrap", phases: [{ phase, label: "x" }] })
  assert.ok(fraction(at("privileged")) > fraction(at("brain")))
  assert.ok(fraction(at("kun")) > fraction(at("github")))
  assert.ok(fraction(at("kun")) < 1)
  assert.equal(fraction(snap({ stage: "done" })), 1)
  assert.equal(fraction(snap()), 0)
  assert.ok(fraction(snap({ stage: "fetching" })) > 0)
  assert.deepEqual(readyBrains(snap({ brain: ["opencode", "claude"] })), ["claude", "opencode"])
})

test("the person is needed while a sign-in waits, and not otherwise", () => {
  assert.equal(needsPerson(snap({ running: true, auth: { task: "codex-device", url: "https://x.test", code: "ABCD-12345" } })), true)
  assert.equal(needsPerson(snap({ running: true, tasks: [{ id: "github-device", state: "your-turn", detail: "Sign in" }] })), true)
  assert.equal(needsPerson(snap({ running: true })), false)
  assert.equal(needsPerson(snap({ running: false, auth: { task: "claude-login", url: "https://x.test", code: null } })), false)
  assert.equal(needsPerson(null), false)
})
