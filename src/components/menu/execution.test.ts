import assert from "node:assert/strict"
import { test } from "node:test"

import type { BannerIssue } from "../tasks/issues.ts"
import { execution, linksOf, splitAsk, stepPrompt } from "./execution.ts"
import { parsePlan } from "./plan-pure.ts"

const make = (number: number, body: string, labels: string[] = []): BannerIssue => ({
  key: `hogwarts#${number}`,
  taskId: null,
  toolkit: [],
  repo: "hogwarts",
  number,
  title: `Sales: Issue ${number}`,
  url: `https://github.com/databayt/hogwarts/issues/${number}`,
  labels,
  assignees: [],
  updatedAt: "",
  body,
  author: null,
  createdAt: "",
  authorAssociation: "",
})
const plan = parsePlan({ id: "x.y", steps: [{ text: "generic" }] })
const accept = "## Outcome\nx\n\n## Acceptance\n- [x] one\n- [ ] two\n\n## Evidence\n- [ ] not a step"

test("the acceptance checklist wins over kun's generic plan, and the next step is the first open one", () => {
  const e = execution({ issue: make(1, accept, ["P1", "for:moed"]), all: [], plan })
  assert.equal(e.from, "acceptance")
  assert.deepEqual(e.steps.map((s) => s.text), ["one", "two"])
  assert.equal(e.next, 1)
  assert.equal(e.owner, "moed")
})

test("own steps win over acceptance, a long run over both, the plan is last", () => {
  const body = `## Steps\n- [ ] a\n\n${accept}`
  assert.equal(execution({ issue: make(1, body), all: [], plan }).from, "issue")
  assert.equal(execution({ issue: make(1, body), all: [], plan, run: { steps: [{ text: "r", done: true }] } }).from, "run")
  assert.equal(execution({ issue: make(1, "text"), all: [], plan }).from, "plan")
  const none = execution({ issue: make(1, "text"), all: [], plan: null })
  assert.deepEqual([none.from, none.steps, none.next], [null, [], -1])
})

test("links: waits for, parts, opens, parent; never itself", () => {
  const parent = make(10, "<!-- kun: task=w; after=; weight=3 -->")
  const a = make(11, "<!-- kun: task=w1; after=; weight=1; parent=hogwarts#10 -->")
  const b = make(12, "<!-- kun: task=w2; after=w1; weight=1; parent=hogwarts#10 -->")
  const c = make(13, "<!-- kun: task=w3; after=w2; weight=1 -->")
  const all = [parent, a, b, c]
  assert.deepEqual(linksOf(b, all).map((l) => [l.kind, l.key]), [["waits", "hogwarts#11"], ["opens", "hogwarts#13"], ["parent", "hogwarts#10"]])
  assert.deepEqual(linksOf(parent, all).map((l) => [l.kind, l.key]), [["part", "hogwarts#11"], ["part", "hogwarts#12"]])
})

test("prompts: one step, and the split ask without kun's hidden lines", () => {
  const i = make(1, `${accept}\n<!-- kun: task=t; weight=1 -->`)
  assert.match(stepPrompt(i, "two"), /hogwarts#1[\s\S]*Only this part: two$/)
  assert.ok(splitAsk(i).startsWith("Issue 1\n\n## Outcome"))
  assert.ok(!splitAsk(i).includes("kun:"))
})
