// node --test src/components/chat/aware.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import type { BoardSprint, SprintTask } from "../pack/types.ts"
import { awareLine, awareOf, carriesAware } from "./aware-pure.ts"
import { makeCtx } from "./context-vector.ts"

const ctx = makeCtx({ dept: "sales", repo: "hogwarts" })
const at = new Date(2026, 11, 8, 12)
const t = (over: Partial<SprintTask>): SprintTask => ({ id: "t", title: "A task", formula: null, issue: null, owner: null, points: null, due: null, state: null, private: false, ...over })
const sprint = (tasks: SprintTask[]): BoardSprint => ({ number: 3, title: "Sprint 3", start: "2026-12-06", end: "2026-12-19", goal: { en: "Money in", ar: "دخل" }, tasks })
const mine = t({ id: "m", title: "Quotes for the schools in their free month", issue: "databayt/hogwarts#517", owner: "abdout", due: "2026-12-12" })
const other = t({ id: "o", title: "Daily follow-up list for the schools in the pipeline", issue: "databayt/hogwarts#516", owner: "aseel" })

test("the snapshot names the sprint and the own task; `private` is false only for a task whose flag is exactly false", () => {
  const a = awareOf(ctx, "abdout", at, { sprint: sprint([mine, other]) })!
  assert.deepEqual(a.sprint, { number: 3, goal: "Money in", daysLeft: 11 })
  assert.deepEqual(a.task, { ref: "databayt/hogwarts#517", title: mine.title, due: "2026-12-12", private: false })
  assert.equal(a.dept, "sales")
})

test("a private task: no title and private true (also a task a kun sent no flag for)", () => {
  const priv = awareOf(ctx, "abdout", at, { sprint: sprint([{ ...mine, private: true }]) })!
  assert.deepEqual(priv.task, { ref: "databayt/hogwarts#517", title: null, due: "2026-12-12", private: true })
  const noFlag = awareOf(ctx, "abdout", at, { sprint: sprint([{ ...mine, private: undefined as unknown as boolean }]) })!
  assert.equal(noFlag.task!.private, true)
  assert.equal(noFlag.task!.title, null)
  assert.equal(JSON.stringify(priv).includes("Quotes for the schools"), false)
})

test("related comes from the person's own words, with its own flag", () => {
  const sp = sprint([mine, other])
  const words = "prepare the daily follow-up for schools in the pipeline"
  const a = awareOf(ctx, "abdout", at, { sprint: sp, text: words })!
  assert.deepEqual(a.related, { ref: "databayt/hogwarts#516", title: other.title, due: null, private: false })
  // No words (a composed request): nothing is guessed from a filled formula.
  assert.equal(awareOf(ctx, "abdout", at, { sprint: sp })!.related, null)
  // A private related task is never matched, so it never reaches the snapshot.
  const hid = awareOf(ctx, "abdout", at, { sprint: sprint([mine, { ...other, private: true }]), text: words })!
  assert.equal(hid.related, null)
})

test("nothing to say is no snapshot", () => {
  assert.equal(awareOf(ctx, "abdout", at, {}), null)
  assert.equal(awareOf(ctx, "abdout", new Date(2026, 11, 20), { sprint: sprint([mine]) }), null, "the sprint is over")
})

test("no snapshot for a resumed chat, another agent, a web seat or the setting off", () => {
  const ok = { target: "kun", session: null, resumed: false, setting: true }
  assert.equal(carriesAware(ok), true)
  assert.equal(carriesAware({ ...ok, session: "abc" }), false)
  assert.equal(carriesAware({ ...ok, resumed: true }), false)
  assert.equal(carriesAware({ ...ok, target: "agent:codex" }), false)
  assert.equal(carriesAware({ ...ok, target: "seat:chatgpt" }), false)
  assert.equal(carriesAware({ ...ok, setting: false }), false)
})

test("the trace line says what the context held", () => {
  const a = awareOf(ctx, "abdout", at, { sprint: sprint([mine]) })!
  assert.equal(awareLine(a, false), "sprint 3 · your task")
})
