// node --test src/components/gabriel/intent.test.ts
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { makeCtx } from "../chat/context-vector.ts"
import { EMPTY_VOCAB } from "../gate/pure.ts"
import { saneCategories } from "../gate/task.ts"
import type { GatePack, GateSource } from "../gate/types.ts"
import { buildTask, runGate } from "../intent/recorded.ts"
import { awareness, workIntent } from "./intent-pure.ts"
import type { TeamResponse } from "../network/types.ts"
import type { BoardSprint, SprintTask } from "../pack/types.ts"
import type { Actor } from "./intelligence.ts"

const PACKS: GatePack[] = JSON.parse(readFileSync(new URL("../gate/packs.fixture.json", import.meta.url), "utf8"))
const categories = saneCategories(JSON.parse(readFileSync(new URL("../gate/categories.fixture.json", import.meta.url), "utf8")))
const actor: Actor = { id: "someone", role: "tech", kind: "user" }

const task = (raw: string, source: GateSource = "typed", refined: string | null = null) =>
  buildTask(runGate({ raw, source, selectedDept: "tech", packs: PACKS, vocab: EMPTY_VOCAB, catalog: [], repo: "machine" }), { id: "t1", refined, categories, selectedDept: "tech" })

test("an intent carries the gate's own task, unchanged", () => {
  const spec = task("fix the login page")
  const w = workIntent(spec, actor)
  assert.equal(w.spec, spec)
  assert.equal(w.id, "t1")
  assert.equal(w.status, "draft")
  assert.equal(w.origin, "chat")
  assert.equal(w.objective, spec.corrected)
  assert.deepEqual(w.contextRefs.find((r) => r.kind === "repo"), { kind: "repo", value: "machine", authority: "selected" })
})

test("a spoken task came in by voice; a refined one states the refined objective", () => {
  assert.equal(workIntent(task("fix the login page", "voice"), actor).origin, "voice")
  assert.equal(workIntent(task("fix the login page", "voice"), actor, { origin: "issue" }).origin, "issue")
  assert.equal(workIntent(task("fix login", "typed", "Repair the login page"), actor).objective, "Repair the login page")
})

test("the snapshot holds null for what was not picked", () => {
  const a = awareness(makeCtx({ dept: "tech", repo: "machine" }), "someone", new Date(0))
  assert.deepEqual(a, {
    ts: "1970-01-01T00:00:00.000Z",
    profile: { login: "someone", dept: "tech", sub: null },
    workspace: { repo: "machine", block: null },
    issue: null,
    environment: { health: null, lang: "en", target: "kun:kun" },
    sprint: null,
    task: null,
    related: null,
    team: null,
  })
})

// ---- awareness: the sprint, the person's task, the related task and the team -------------------------------------

const ctx = makeCtx({ dept: "sales", repo: "hogwarts" })
const sprintTask = (over: Partial<SprintTask>): SprintTask => ({ id: "t", title: "A task", formula: null, issue: null, owner: null, points: null, due: null, state: null, private: false, ...over })
const board = (end: string, tasks: SprintTask[]): BoardSprint => ({ number: 3, title: "Sprint 3", start: "2026-12-06", end, goal: { en: "Money in", ar: "دخل" }, tasks })
const mine = sprintTask({ id: "m", title: "Quotes for the schools in their free month", issue: "databayt/hogwarts#517", owner: "Abdout", due: "2026-12-12" })
const other = sprintTask({ id: "o", title: "Daily follow-up list for the schools in the pipeline", issue: "databayt/hogwarts#516", owner: "aseel" })
const local = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h)

test("daysLeft counts whole local days to the last day, 0 on it, and the sprint is null once it is over", () => {
  const left = (end: string, at: Date) => awareness(ctx, "abdout", at, { sprint: board(end, []) }).sprint?.daysLeft ?? null
  assert.equal(left("2026-12-19", local(2026, 12, 8)), 11)
  assert.equal(left("2026-12-19", local(2026, 12, 8, 0)), 11)
  assert.equal(left("2026-12-19", local(2026, 12, 8, 23)), 11)
  assert.equal(left("2026-12-19", local(2026, 12, 19, 23)), 0)
  assert.equal(left("2026-12-19", local(2026, 12, 20, 0)), null)
  assert.equal(left("soon", local(2026, 12, 8)), null)
  assert.equal(awareness(ctx, "abdout", local(2026, 12, 8)).sprint, null)
})

test("the goal follows the language and falls back to the other one", () => {
  const goal = (c: typeof ctx, g: { en: string; ar: string }) => awareness(c, "abdout", local(2026, 12, 8), { sprint: { ...board("2026-12-19", []), goal: g } }).sprint?.goal
  assert.equal(goal(ctx, { en: "Money in", ar: "دخل" }), "Money in")
  assert.equal(goal({ ...ctx, lang: "ar" }, { en: "Money in", ar: "دخل" }), "دخل")
  assert.equal(goal({ ...ctx, lang: "ar" }, { en: "Money in", ar: "" }), "Money in")
})

test("the person's own open task is named; a private one has no title; another person's is not theirs", () => {
  const at = local(2026, 12, 8)
  const a = awareness(ctx, "abdout", at, { sprint: board("2026-12-19", [other, mine]) })
  assert.deepEqual(a.task, { ref: "databayt/hogwarts#517", title: mine.title, due: "2026-12-12" })
  const hidden = awareness(ctx, "abdout", at, { sprint: board("2026-12-19", [{ ...mine, private: true }]) })
  assert.deepEqual(hidden.task, { ref: "databayt/hogwarts#517", title: null, due: "2026-12-12" })
  assert.equal(awareness(ctx, "someone", at, { sprint: board("2026-12-19", [mine]) }).task, null)
  assert.equal(awareness(ctx, "abdout", at, { sprint: board("2026-12-19", [{ ...mine, state: "done" }]) }).task, null)
  // A sprint that is over carries nothing.
  assert.equal(awareness(ctx, "abdout", local(2026, 12, 20), { sprint: board("2026-12-19", [mine]) }).task, null)
})

test("a related task comes from the words, never a private one, and never the person's own", () => {
  const at = local(2026, 12, 8)
  const sp = board("2026-12-19", [other, mine])
  const rel = (text: string, s: BoardSprint = sp, login = "abdout") => awareness(ctx, login, at, { sprint: s, text }).related
  assert.deepEqual(rel("prepare the daily follow-up for schools in the pipeline"), { ref: "databayt/hogwarts#516", title: other.title })
  assert.equal(rel("write the quotes for the schools in the free month"), null, "that is the person's own task")
  assert.deepEqual(rel("write the quotes for the schools in the free month", sp, "someone"), { ref: "databayt/hogwarts#517", title: mine.title })
  assert.equal(rel("prepare the daily follow-up for schools in the pipeline", board("2026-12-19", [{ ...other, private: true }, mine])), null)
  assert.equal(rel("fix the login page"), null)
  assert.equal(awareness(ctx, "abdout", at, { sprint: sp }).related, null)
})

test("the team lists people of this department online now, not the person, at most five, by name", () => {
  const at = local(2026, 12, 8)
  const seen = new Date(at.getTime() - 60_000).toISOString()
  const stale = new Date(at.getTime() - 3_600_000).toISOString()
  const m = (login: string, name: string, departments: string[], online: boolean, lastSeenAt: string | null = seen) =>
    ({ login, name, os: "macos", departments, lastSeenAt, healthOk: null, currentTask: null, online, resources: null }) as unknown as TeamResponse["machines"][number]
  const team: TeamResponse = {
    machines: [
      m("abdout", "Abdout", ["sales"], true),
      m("moutaz", "Moutaz", ["sales", "tech"], true),
      m("aseel", "Aseel", ["sales"], true),
      m("ali", "Ali", ["tech"], true),
      m("nashwa", "Nashwa", ["sales"], false),
      m("old", "Old", ["sales"], true, stale),
      ...["b", "c", "d", "e", "f"].map((n) => m(n, `Zed ${n}`, ["sales"], true)),
    ],
  }
  const t = awareness(ctx, "Abdout", at, { team }).team
  assert.deepEqual(t, { lead: null, online: ["Aseel", "Moutaz", "Zed b", "Zed c", "Zed d"] })
  assert.equal(awareness(ctx, "abdout", at).team, null)
  assert.deepEqual(awareness(ctx, "abdout", at, { team: { machines: [] } }).team, { lead: null, online: [] })
})
