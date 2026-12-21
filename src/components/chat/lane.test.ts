// node --test src/components/chat/lane.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"
import type { IntentLane, LaneChoice } from "../gate/types.ts"
import { choiceOf, chosenParts, formulaWords, laneRoute, laneRun, withOwn } from "./lane-pure.ts"
import { emptyTrace, traceReduce } from "./trace-fold.ts"

const choice = (id: string, route: string, mode: string, model: string, effort: string): LaneChoice => ({ id, en: id, ar: id, route, mode, model, effort })
const lane: IntentLane = { id: "fix", choices: [choice("ask", "quick", "auto", "sonnet", "low"), choice("fix", "do", "auto", "opus", "medium")] }

test("the chat's lane is the one its id names", () => {
  assert.equal(choiceOf(lane)?.model, "opus")
  assert.equal(choiceOf({ ...lane, id: "gone" }), null)
  assert.equal(choiceOf(null), null)
})

test("a lane fills only an open model and effort", () => {
  assert.deepEqual(laneRun(lane, null, null, true), { model: "opus", effort: "medium" })
  assert.deepEqual(laneRun(lane, "sonnet", null, true), { model: "sonnet", effort: "medium" })
  assert.deepEqual(laneRun(lane, null, null, false), { model: null, effort: null })
  assert.deepEqual(laneRun(null, null, "high", true), { model: null, effort: "high" })
})

test("a changed lane never opens up a plan-mode chat", () => {
  const fix = choiceOf(lane)
  assert.equal(laneRoute(fix, "plan"), null)
  assert.equal(laneRoute(fix, undefined), null)
  assert.equal(laneRoute(fix, "auto"), "do")
  assert.equal(laneRoute(choice("check", "plan", "plan", "opus", "medium"), "auto"), "plan")
  assert.equal(laneRoute(null, "auto"), null)
})

test("the line after a send says who took it, and when the turn could only plan", () => {
  const route = (more: object) => traceReduce(emptyTrace(), { kind: "route", driver: "claude", model: "opus", agent: "tech", permission: "plan", ...more })
  assert.deepEqual(chosenParts(undefined), { who: [], plans: false })
  assert.deepEqual(chosenParts(emptyTrace()), { who: [], plans: false })
  assert.deepEqual(chosenParts(route({})), { who: ["Opus", "tech"], plans: true })
  // The model that answered stands over the one that was asked for, and a run that moved names where it went.
  const moved = traceReduce(traceReduce(route({ permission: "bypassPermissions" }), { kind: "init", model: "claude-sonnet-5-5" }), { kind: "fallback", from: "claude", to: "codex", reason: "limit" })
  assert.deepEqual(chosenParts(moved), { who: ["Codex", "Sonnet", "tech"], plans: false })
})

test("a kind's model chosen in Settings stands over kun's", () => {
  const [ask, fix] = withOwn(lane.choices, { fix: { model: "sonnet", effort: null } })
  assert.deepEqual([ask!.model, fix!.model, fix!.effort], ["sonnet", "sonnet", "medium"])
  assert.deepEqual(withOwn(lane.choices, null), lane.choices)
})

test("a matched formula is said in words", () => {
  assert.equal(formulaWords("marketing.post.publish"), "Post publish")
  assert.equal(formulaWords("tech.fix-bug"), "Fix bug")
  assert.equal(formulaWords("tech"), null)
  assert.equal(formulaWords(null), null)
})
