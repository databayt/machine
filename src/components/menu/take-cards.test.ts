import assert from "node:assert/strict"
import { test } from "node:test"

import { parseKunLine } from "./issue-line.ts"
import { parsePlan } from "./plan-pure.ts"
import { takeCards, type TakeIssue } from "./take-cards.ts"
import type { Workflow } from "./workflow-card.tsx"

const issue: TakeIssue = {
  title: "Arabic RTL layout broken on mobile",
  labels: ["P1", "dept:tech"],
  body: "See https://github.com/databayt/hogwarts/issues/12 and the screenshot.\n<!-- kun: task=t1; repos=hogwarts,kun; formula=tech.repo.check; weight=2 -->",
  repo: "hogwarts",
  number: 515,
}
const rawPlan = {
  id: "tech.repo.check",
  route: { id: "do", mode: "auto", lane: "work", agent: "tech", model: "opus", effort: "medium", label: { en: "Do it now", ar: "نفّذ الآن" } },
  agents: ["tech"],
  skills: ["check", "qa"],
  tools: ["lang"],
  repos: ["kun", "mkan"],
  steps: [{ text: "Run the check" }, { text: "Fix the layout" }],
}
const kun = parseKunLine(issue.body)
const wf: Workflow[] = []
const base = { issue, kun, toolkit: [], workflows: wf, keywords: ["lang", "responsive", "scrap"], blocks: [{ repo: "hogwarts", block: "lang" }, { repo: "mkan", block: "booking" }] }

test("with a plan: route first, four cards, fixed order", () => {
  const cards = takeCards({ ...base, plan: parsePlan(rawPlan) })
  assert.equal(cards.length, 4)
  assert.equal(cards[0].kind, "route")
  const order = ["route", "repos", "skills", "context", "steps", "brainstorm"]
  const idx = cards.map((c) => order.indexOf(c.kind))
  assert.deepEqual(idx, [...idx].sort((a, b) => a - b))
  const route = cards[0]
  assert.ok(route.kind === "route" && route.meta === "work · opus · medium" && route.agent === "tech")
})

test("without a plan: no route card, still at most four, brainstorm can fill", () => {
  const cards = takeCards({ ...base, plan: null, issue: { ...issue, body: "", title: "Zzz" }, keywords: [], blocks: [] })
  assert.ok(!cards.some((c) => c.kind === "route"))
  assert.ok(cards.length <= 4)
  assert.ok(cards.some((c) => c.kind === "brainstorm"))
  const b = cards.find((c) => c.kind === "brainstorm")
  assert.ok(b && b.kind === "brainstorm" && b.prompt.startsWith("Plan before doing: Fix databayt/hogwarts#515"))
})

test("repos are deduped, the issue's own first, blocks of that repo only", () => {
  const cards = takeCards({ ...base, plan: parsePlan(rawPlan) })
  const repos = cards.find((c) => c.kind === "repos")
  assert.ok(repos && repos.kind === "repos")
  assert.deepEqual(repos.repos.map((r) => r.repo), ["hogwarts", "kun", "mkan"])
  assert.deepEqual(repos.repos[0].blocks, ["lang"])
  assert.deepEqual(repos.repos[2].blocks, [])
})

test("steps fall back to the issue's checklist", () => {
  const body = "## Steps\n- [ ] one\n- [x] two\n- [ ] three\n- [ ] four"
  const cards = takeCards({ ...base, issue: { ...issue, body }, plan: parsePlan({ id: "x" }), kun: parseKunLine(body) })
  const steps = cards.find((c) => c.kind === "steps")
  assert.ok(steps && steps.kind === "steps")
  assert.deepEqual(steps.steps, ["one", "two", "three"])
})

test("parsePlan keeps an old plan (no route) working and reads the new fields", () => {
  const old = parsePlan({ id: "x", route: { id: "do", lane: "work", label: { en: "Do" } } })
  assert.equal(old?.route?.lane, "work")
  assert.equal(old?.route?.model, "")
  assert.equal(parsePlan({ id: "x" })?.route, undefined)
})

test("without a plan, the department's default route fills the route card", () => {
  const fallbackRoute = { id: "plan", mode: "plan", lane: "judge", agent: "tech", model: "opus", effort: "high", label: { en: "Plan first", ar: "خطة أولاً" } }
  const cards = takeCards({ ...base, plan: null, fallbackRoute })
  assert.equal(cards[0].kind, "route")
  assert.equal(cards[0].kind === "route" && cards[0].meta, "judge · opus · high")
  // kun's own plan still wins over the default
  const planned = takeCards({ ...base, plan: parsePlan(rawPlan), fallbackRoute })
  assert.equal(planned[0].kind === "route" && planned[0].meta, "work · opus · medium")
})
