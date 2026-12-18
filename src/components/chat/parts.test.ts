import assert from "node:assert/strict"
import { test } from "node:test"

import type { Event } from "../driver/types.ts"
import { type Part, draftText, finishParts, foldPart, roughTokens, planAccepted } from "./parts-pure.ts"
import { pastMessages } from "./past-pure.ts"
import { emptyTrace, workedLine } from "./trace-pure.ts"
import { type ToolRow, rowsOf } from "./rows-pure.ts"

const fold = (events: Event[]): readonly Part[] => events.reduce<readonly Part[]>((p, e) => foldPart(p, e), [])
const tool = (id: string | null, name: string, summary: string | null = null, parent: string | null = null): Event => ({ kind: "tool", id, parent, name, summary })
const result = (id: string, preview = "", o: Partial<{ ok: boolean; lines: number; diff: boolean }> = {}): Event => ({
  kind: "toolresult", id, ok: o.ok ?? true, preview, lines: o.lines ?? (preview ? preview.split("\n").length : 0), diff: o.diff ?? false,
})
const row = (events: Event[], ar = false) => rowsOf(fold(events), ar)[0] as ToolRow

test("pieces grow one block and the finished block replaces them", () => {
  const p = fold([{ kind: "delta", text: "Hel" }, { kind: "delta", text: "lo" }])
  assert.deepEqual(p, [{ kind: "text", text: "Hello", draft: true }])
  assert.equal(draftText(p), "Hello")
  const q = foldPart(p, { kind: "text", text: "Hello!" })
  assert.deepEqual(q, [{ kind: "text", text: "Hello!" }])
  assert.equal(roughTokens([{ kind: "text", text: "a".repeat(40) }]), 10)
})

test("text and tools keep the order they happened in", () => {
  const rows = rowsOf(fold([{ kind: "text", text: "First." }, tool("1", "Bash", "ls"), result("1", "a"), { kind: "text", text: "Then." }]))
  assert.deepEqual(rows.map((r) => (r.kind === "text" ? r.text : r.name)), ["First.", "Bash", "Then."])
})

test("a skill, a read and an edit read the way Claude Code prints them", () => {
  const skill = row([tool("1", "Skill", "account"), result("1", "Launching skill: account")])
  assert.deepEqual([skill.name, skill.arg, skill.note, skill.state], ["Skill", "account", "Loaded skill", "ok"])
  assert.equal(row([tool("1", "Read", "/Users/x/a.ts"), result("1", "", { lines: 42 })]).note, "Read 42 lines")
  assert.equal(row([tool("1", "Read", "/Users/x/a.ts")]).arg, "~/a.ts")
  const edit = row([tool("1", "Edit", "a.ts"), result("1", "-alpha\n+beta\n+gamma", { diff: true })])
  assert.deepEqual([edit.name, edit.note, edit.body], ["Update", "Added 2 lines, removed 1 line", ["-alpha", "+beta", "+gamma"]])
})

test("a command shows three lines and counts the rest of the whole output, not of what was kept", () => {
  const r = row([tool("1", "Bash", "seq 1 900"), result("1", "1\n2\n3\n4\n5", { lines: 900 })])
  assert.deepEqual([r.body, r.hidden, r.note], [["1", "2", "3"], 897, null])
  assert.equal(row([tool("1", "Bash", "true"), result("1")]).note, "(No output)")
})

test("a failure is red and says why; a stopped call says it was interrupted", () => {
  const r = row([tool("1", "Bash", "cat x"), result("1", "Exit code 1", { ok: false })])
  assert.deepEqual([r.state, r.body, r.note], ["fail", ["Exit code 1"], null])
  const off = row([tool("1", "Bash", "sleep 9"), { kind: "done", session: null, ok: false, result: "stopped" }])
  assert.deepEqual([off.state, off.note], ["off", "Interrupted"])
})

test("calls to one server in a row are one row, and so are reads and searches", () => {
  const two = [tool("1", "mcp__chrome-devtools__click"), result("1"), tool("2", "mcp__chrome-devtools__navigate_page")]
  assert.equal(row(two).name, "Calling chrome-devtools 2 times…")
  const done = row([...two, result("2")])
  assert.deepEqual([done.name, done.state, done.steps.length], ["Called chrome-devtools 2 times", "ok", 2])
  assert.equal(rowsOf(fold([...two, tool("3", "mcp__kun__team")])).length, 2)
  const look = row([tool("1", "Grep", "x"), result("1", "a"), tool("2", "Read", "b"), result("2", "", { lines: 3 }), tool("3", "Read", "c"), result("3", "", { lines: 3 })])
  assert.equal(look.name, "Searched for 1 pattern, read 2 files")
})

test("an agent's steps sit under it", () => {
  const rows = rowsOf(fold([tool("a", "Agent", "Count lines"), tool("b", "Bash", "wc -l", "a"), result("b", "1"), result("a", "Done")]))
  assert.equal(rows.length, 1)
  const r = rows[0] as ToolRow
  assert.deepEqual([r.name, r.note, r.steps.map((s) => s.text)], ["Agent", "Done · 1 step", ["Bash(wc -l)"]])
})

test("a driver that names no ids still finishes its rows", () => {
  const rows = rowsOf(fold([tool(null, "shell", "ls"), tool(null, "shell", "pwd"), { kind: "text", text: "ok" }])) as ToolRow[]
  assert.deepEqual(rows.slice(0, 2).map((r) => r.state), ["ok", "ok"])
})

test("finishing cleans every text and drops what is left empty", () => {
  const p = finishParts(fold([{ kind: "text", text: "[[do:x]]" }, tool("1", "Bash"), { kind: "text", text: "Hi" }]), (t) => t.replace(/\[\[.*/, ""))
  assert.deepEqual(p.map((x) => x.kind), ["tool", "text"])
})

test("a reopened chat shows its turns, and none of them can be retried or handed on", () => {
  const all = pastMessages([
    { user: "Fix it", events: [{ kind: "text", text: "On it." }, tool("1", "Bash", "ls"), { kind: "text", text: "Done." }] },
    { user: "stopped early", events: [] },
  ])
  assert.deepEqual(all.map((m) => [m.role, m.text]), [["user", "Fix it"], ["assistant", "On it.\n\nDone."], ["user", "stopped early"]])
  assert.ok(all.every((m) => m.local && m.command))
})

test("a finished turn leaves Claude Code's line, with the model that answered", () => {
  const t = { ...emptyTrace(), init: { model: "claude-opus-5-5", tools: [], mcp: [] }, usage: { inputTokens: 1, outputTokens: 1, costUsd: null, turns: 1, ms: 54_200 } }
  assert.equal(workedLine(t, false), "Worked for 54s · Opus")
  assert.equal(workedLine(emptyTrace(), false), null)
})

test("a plan accepted inside its turn leaves nothing to accept; one sent back still does", () => {
  const plan = (ok: boolean) => [{ kind: "tool", id: "t", parent: null, name: "ExitPlanMode", summary: null, state: ok ? "ok" : "fail", preview: "", lines: 0, diff: false } as const]
  assert.equal(planAccepted(plan(true)), true)
  assert.equal(planAccepted(plan(false)), false)
  assert.equal(planAccepted(undefined), false)
})
