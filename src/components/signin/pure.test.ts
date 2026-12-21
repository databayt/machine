// node --test src/components/signin/pure.test.ts
import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"

import type { BrainView } from "../model/types.ts"
import type { SeatStatus } from "../brainstorm/types.ts"
import { AGENT_ORDER, AGENT_STEPS, agentRows, cellFor, checkedAt, FACTS, ladderReady, seatCell, seatInstalled, setupHref } from "./pure.ts"

type S = Parameters<typeof cellFor>[0][number]
const step = (id: string, status: S["status"], stage = "agents"): S => ({ id, stage, status })

test("every id in the table is a real step of kun's catalog (when this computer has kun)", (t) => {
  const kun = process.env.KUN_DIR || join(homedir(), "kun")
  const file = join(kun, ".claude", "machine", "readiness.json")
  if (!existsSync(file)) return t.skip("no kun catalog here")
  const ids = new Set((JSON.parse(readFileSync(file, "utf8")).steps as { id: string }[]).map((s) => s.id))
  for (const agent of AGENT_ORDER) for (const fact of FACTS) for (const id of AGENT_STEPS[agent][fact]) assert.ok(ids.has(id), `${agent}.${fact}: ${id}`)
})

test("the table maps every agent to its installed, signed-in and compiled steps", () => {
  assert.deepEqual(AGENT_STEPS.claude, {
    installed: ["claude.cli", "win.claude.cli"],
    signedIn: ["anthropic.login", "win.anthropic.login"],
    compiled: ["compile.claude", "win.compile.claude"],
  })
  assert.deepEqual(AGENT_STEPS.codex.signedIn, ["codex.login"])
  assert.deepEqual(AGENT_STEPS.opencode.installed, ["opencode.cli", "win.opencode.cli"])
  assert.deepEqual(AGENT_STEPS.hermes.compiled, ["compile.hermes", "win.compile.hermes"])
  assert.deepEqual(AGENT_STEPS.antigravity.installed, ["agy.cli"])
  // The free lane has no native config to compile: a dash, never a guess.
  assert.deepEqual(AGENT_STEPS.free.compiled, [])
  assert.deepEqual(AGENT_ORDER, ["claude", "codex", "opencode", "hermes", "antigravity", "free"])
})

test("a fact reads from the first step this computer has; none is a dash", () => {
  const steps = [step("claude.cli", "pass"), step("win.claude.cli", "fail"), step("codex.login", "fail"), step("hermes.cli", "pending")]
  assert.equal(cellFor(steps, [], ["claude.cli", "win.claude.cli"]).kind, "ready")
  assert.equal(cellFor(steps, [], ["win.claude.cli"]).kind, "notReady")
  assert.deepEqual(cellFor(steps, [], ["codex.login"]), { kind: "notReady", stepId: "codex.login", stage: "agents" })
  // Checked by nobody yet: unknown, not a yes or a no.
  assert.equal(cellFor(steps, [], ["hermes.cli"]).kind, "unknown")
  // No step on this system: a dash.
  assert.deepEqual(cellFor(steps, [], ["nope"]), { kind: "none" })
  assert.deepEqual(cellFor(steps, [], []), { kind: "none" })
})

test("a skipped or removed step is not a fact on this computer", () => {
  const steps = [step("compile.agy", "skip"), step("win.compile.agy", "pass"), step("agy.cli", "pass")]
  // The skipped mac step falls through to its windows twin.
  assert.equal(cellFor(steps, [], ["compile.agy", "win.compile.agy"]).kind, "ready")
  assert.equal(cellFor(steps, [], ["compile.agy"]).kind, "none")
  assert.equal(cellFor(steps, ["agy.cli"], ["agy.cli"]).kind, "none")
  assert.equal(cellFor([step("x", "update-available")], [], ["x"]).kind, "ready")
  assert.equal(cellFor([step("x", "human")], [], ["x"]).kind, "notReady")
  assert.equal(cellFor([step("x", "fixing")], [], ["x"]).kind, "unknown")
})

test("agent rows: a row that is not ready points at its first failing step", () => {
  const steps = [
    step("claude.cli", "pass", "agents"),
    step("anthropic.login", "fail", "accounts"),
    step("compile.claude", "fail", "engine"),
    step("codex.cli", "pass"),
    step("codex.login", "pass"),
    step("compile.codex", "pass", "engine"),
  ]
  const rows = agentRows(steps, [])
  assert.equal(rows.length, 6)
  const claude = rows[0]
  assert.equal(claude.id, "claude")
  assert.deepEqual(claude.fix, { stepId: "anthropic.login", stage: "accounts" })
  assert.equal(rows[1].fix, null)
  // Nothing known: every cell is a dash and there is nothing to link to.
  const none = agentRows([], [])
  assert.ok(none.every((r) => r.fix === null && FACTS.every((f) => r.cells[f].kind === "none")))
  assert.equal(setupHref("ar", { stepId: "anthropic.login", stage: "accounts" }), "/ar/setup/?stage=accounts&step=anthropic.login")
  assert.equal(setupHref("en", { stepId: "a b", stage: "x&y" }), "/en/setup/?stage=x%26y&step=a%20b")
})

test("last checked is the readiness state's own timestamp", () => {
  assert.equal(checkedAt("2026-11-30T10:00:00Z")?.toISOString(), "2026-11-30T10:00:00.000Z")
  assert.equal(checkedAt(1_795_000_000)?.getTime(), 1_795_000_000_000)
  assert.equal(checkedAt(1_795_000_000_000)?.getTime(), 1_795_000_000_000)
  assert.equal(checkedAt(null), null)
  assert.equal(checkedAt(undefined), null)
  assert.equal(checkedAt(""), null)
  assert.equal(checkedAt("yesterday"), null)
})

const seatStatus = (over: Partial<SeatStatus> = {}): SeatStatus => ({ adapter: true, ready: true, needsLogin: false, limit: null, busy: false, url: null, away: false, ...over })

test("a seat's answer: ready, needs sign-in, closed, or unknown", () => {
  assert.deepEqual(seatCell({ status: seatStatus() }), { kind: "ready", limit: false })
  assert.deepEqual(seatCell({ status: seatStatus({ limit: "quota used" }) }), { kind: "ready", limit: true })
  assert.equal(seatCell({ status: seatStatus({ ready: false, needsLogin: true }) }).kind, "notReady")
  // A page still loading, or no adapter in it, says nothing.
  assert.equal(seatCell({ status: seatStatus({ ready: false }) }).kind, "unknown")
  assert.equal(seatCell({ status: seatStatus({ adapter: false, ready: false }) }).kind, "unknown")
  assert.equal(seatCell({ error: "the chatgpt seat is not open" }).kind, "closed")
  assert.equal(seatCell({ error: "the page did not answer in time" }).kind, "unknown")
  assert.equal(seatInstalled({ adapter: true }), "ready")
  assert.equal(seatInstalled({ adapter: false }), "notReady")
})

const brain = (over: { claude?: boolean; omni?: [boolean, boolean] } = {}): BrainView => ({
  current: "claude",
  routes: [
    { route: "claude", installed: over.claude ?? true, key_set: true, proxy_up: false, model: "" },
    { route: "omniroute", installed: over.omni?.[0] ?? false, key_set: over.omni?.[1] ?? false, proxy_up: false, model: "" },
  ],
})
const row = (id: string, enabled: boolean, status: string) => ({ id, enabled, status }) as never

test("the ladder: each step ready or not from what the page loads, unknown is not ready", () => {
  const none = ladderReady({ brain: null, providers: null, seats: null })
  assert.deepEqual(none, { claude: false, pool: false, nous: false, seat: false })
  const all = ladderReady({
    brain: brain(),
    providers: { pool_ready: true, rows: [row("nous", true, "connected")] },
    seats: [{ adapter: true }],
  })
  assert.deepEqual(all, { claude: true, pool: true, nous: true, seat: true })
  // Without the providers the pool reads from its route card: installed and keyed.
  assert.equal(ladderReady({ brain: brain({ omni: [true, true] }), providers: null, seats: null }).pool, true)
  assert.equal(ladderReady({ brain: brain({ omni: [true, false] }), providers: null, seats: null }).pool, false)
  // The providers' own word wins when they are known.
  assert.equal(ladderReady({ brain: brain({ omni: [true, true] }), providers: { pool_ready: false, rows: [] }, seats: null }).pool, false)
  assert.equal(ladderReady({ brain: brain(), providers: { pool_ready: true, rows: [row("nous", false, "connected")] }, seats: null }).nous, false)
  assert.equal(ladderReady({ brain: brain(), providers: { pool_ready: true, rows: [row("nous", true, "unknown")] }, seats: null }).nous, false)
  assert.equal(ladderReady({ brain: brain(), providers: null, seats: [{ adapter: false }] }).seat, false)
  assert.equal(ladderReady({ brain: brain({ claude: false }), providers: null, seats: null }).claude, false)
})
