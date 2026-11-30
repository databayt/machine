// node --test src/components/menu/plan-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import type { Task } from "../tasks/types.ts"
import { dueShort, issuePlan, parsePlan, parseSteps, pointsShort, withRunSteps } from "./plan-pure.ts"

const task = (over: Partial<Task> = {}): Task => ({
  id: "databayt/kun#1",
  repo: "kun",
  number: 1,
  title: "t",
  url: "",
  department: "sales",
  status: "todo",
  holder: null,
  priority: null,
  sprint: null,
  order: 1,
  auto: false,
  kun: { repos: [], items: [], after: [], driver: null },
  afterOpen: [],
  body: "",
  updatedAt: "",
  points: null,
  private: false,
  ...over,
})

const raw = {
  id: "sales.followup.today",
  dept: "sales",
  label: { en: "Who to follow up", ar: "من أتابع اليوم؟" },
  route: { id: "plan", mode: "plan", lane: "judge", agent: "sales", label: { en: "Plan first", ar: "خطة" } },
  data: "private",
  record: "none",
  gate: null,
  steps: [{ text: "A table" }, { text: "One line" }],
  steps_from: "deliverable",
  stages: [],
  agents: ["sales", "funnel"],
  skills: ["scrape", "funnel"],
  tools: [],
  keywords: { en: ["follow up"], ar: ["متابعة"] },
  workflow: null,
  items: ["skill:scrape", "plugin:kun-sales"],
  repos: ["kun"],
}

test("parseSteps: the task list under a Steps heading, any level and case, to the next heading", () => {
  const body = ["Intro", "- [ ] not here", "### STEPS", "- [ ] one", "- [x] two", "* [X] three", "1. [ ] four", "- plain bullet", "## Notes", "- [ ] after"].join("\n")
  assert.deepEqual(parseSteps(body), [
    { text: "one", done: false },
    { text: "two", done: true },
    { text: "three", done: true },
    { text: "four", done: false },
  ])
  assert.deepEqual(parseSteps("## Plan\n- [ ] x"), [])
  assert.deepEqual(parseSteps(""), [])
  assert.equal(parseSteps("## Steps:\r\n- [ ] crlf\r\n").length, 1)
})

test("parsePlan: a plan, or null", () => {
  assert.equal(parsePlan(null), null)
  assert.equal(parsePlan({ error: "no such formula" }), null)
  assert.equal(parsePlan([1]), null)
  assert.equal(parsePlan("x"), null)
  const p = parsePlan(raw)
  assert.equal(p?.id, "sales.followup.today")
  assert.deepEqual(p?.steps, ["A table", "One line"])
  assert.equal(p?.workflow, null)
  assert.equal(p?.gate, "")
  // Tolerant: missing fields are defaults, odd types are dropped.
  const bare = parsePlan({ id: "x", agents: "no", keywords: 3, stages: [1, { key: "a", tool: 7 }] })
  assert.deepEqual(bare?.agents, [])
  assert.equal(bare?.stages.length, 1)
  assert.equal(bare?.stages[0].tool, "")
})

test("issuePlan: the issue's own steps win, with done flags", () => {
  const v = issuePlan(task({ body: "## Steps\n- [x] a\n- [ ] b" }), parsePlan(raw), false)
  assert.equal(v.stepsFrom, "issue")
  assert.deepEqual(v.steps, [{ text: "a", done: true }, { text: "b", done: false }])
})

test("issuePlan: the plan's steps when steps_from is steps, else stages, else the deliverable", () => {
  assert.equal(issuePlan(task(), parsePlan({ ...raw, steps_from: "steps" }), false).stepsFrom, "steps")
  const stages = [
    { n: 1, key: "request", label: { en: "Request", ar: "طلب" }, tool: "produce" },
    { n: 2, key: "brief", label: { en: "Brief", ar: "موجز" }, tool: "" },
  ]
  const s = issuePlan(task(), parsePlan({ ...raw, stages }), true)
  assert.equal(s.stepsFrom, "stages")
  assert.deepEqual(s.steps.map((x) => x.text), ["1. طلب · produce", "2. موجز"])
  assert.ok(s.steps.every((x) => x.done === null))
  // One stage is not a journey: the deliverable bullets show instead.
  assert.equal(issuePlan(task(), parsePlan({ ...raw, stages: stages.slice(0, 1) }), false).stepsFrom, "deliverable")
  assert.equal(issuePlan(task(), parsePlan(raw), false).stepsFrom, "deliverable")
})

test("issuePlan: tools, skills, agents, the language's keywords with a fallback, plugins", () => {
  const v = issuePlan(task(), parsePlan(raw), true)
  assert.deepEqual(v.skills, ["scrape", "funnel"])
  assert.deepEqual(v.agents, ["sales", "funnel"])
  assert.deepEqual(v.keywords, ["متابعة"])
  assert.deepEqual(v.plugins, ["kun-sales"])
  assert.deepEqual(issuePlan(task(), parsePlan({ ...raw, keywords: { en: ["only en"], ar: [] } }), true).keywords, ["only en"])
})

test("issuePlan: config rows, and never the lane, the model or the permission mode", () => {
  const t = task({ points: 3, kun: { repos: ["hogwarts", "kun"], items: [], after: [], driver: "claude", due: "2026-12-10" } })
  const v = issuePlan(t, parsePlan({ ...raw, record: "film", gate: "script" }), false)
  assert.deepEqual(v.config, [
    { key: "data", value: "private" },
    { key: "repos", value: "hogwarts, kun" },
    { key: "due", value: "2026-12-10" },
    { key: "points", value: "3" },
    { key: "record", value: "film" },
    { key: "gate", value: "script" },
  ])
  assert.ok(!JSON.stringify(v).match(/judge|lane|claude|"mode"/))
  // Own data and record none: nothing to say.
  assert.deepEqual(issuePlan(task(), parsePlan({ ...raw, data: "own" }), false).config, [])
  assert.equal(issuePlan(task({ private: true }), null, false).config[0].key, "data")
})

test("issuePlan: nothing at all is empty", () => {
  assert.equal(issuePlan(task(), null, false).empty, true)
  assert.equal(issuePlan(task({ body: "## Steps\n- [ ] a" }), null, false).empty, false)
  assert.equal(issuePlan(task(), parsePlan({ id: "x" }), false).empty, true)
})

test("withRunSteps: a long run's steps replace the plan's and tick; no steps changes nothing", () => {
  const base = issuePlan(task({ body: "## Steps\n- [ ] mine" }), parsePlan(raw), false)
  const merged = withRunSteps(base, { steps: [{ text: "a", done: true }, { text: "b", done: false }] })
  assert.equal(merged.stepsFrom, "long")
  assert.deepEqual(merged.steps, [{ text: "a", done: true }, { text: "b", done: false }])
  // The rest of the plan (tools, config) stays as it was, and the input is not changed.
  assert.deepEqual(merged.skills, base.skills)
  assert.deepEqual(merged.config, base.config)
  assert.equal(base.stepsFrom, "issue")
  // A card with nothing to say is no longer empty once a run gives it steps.
  const bare = issuePlan(task(), null, false)
  assert.equal(bare.empty, true)
  assert.equal(withRunSteps(bare, { steps: [{ text: "x", done: false }] }).empty, false)
  // No run, or a run whose plan is not written yet: unchanged.
  assert.equal(withRunSteps(base, null), base)
  assert.equal(withRunSteps(base, undefined), base)
  assert.equal(withRunSteps(base, { steps: [] }), base)
})

test("short forms for the issue card", () => {
  assert.deepEqual([1, 3].map((n) => pointsShort(n, false)), ["1 pt", "3 pts"])
  assert.deepEqual([1, 2, 3, 11].map((n) => pointsShort(n, true)), ["نقطة", "نقطتان", "3 نقاط", "11 نقطة"])
  assert.match(dueShort("2026-12-10", false), /Dec/)
  assert.match(dueShort("2026-12-10", false), /10/)
  assert.equal(dueShort("soon", false), "soon")
})
