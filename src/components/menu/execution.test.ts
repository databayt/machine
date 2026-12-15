import assert from "node:assert/strict"
import { test } from "node:test"

import type { BannerIssue } from "../tasks/issues.ts"
import { execution, linksOf, paragraph } from "./execution.ts"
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

test("the acceptance checklist wins over kun's generic plan", () => {
  const e = execution({ issue: make(1, accept, ["P1", "for:moed"]), all: [], plan })
  assert.equal(e.from, "acceptance")
  assert.deepEqual(e.steps.map((s) => s.text), ["one", "two"])
  assert.equal(e.owner, "moed")
})

test("acceptance wins over own steps, the plan is last", () => {
  const steps = "## Steps\n- [ ] a\n\n"
  assert.equal(execution({ issue: make(1, steps + accept), all: [], plan }).from, "acceptance")
  assert.equal(execution({ issue: make(1, steps), all: [], plan }).from, "issue")
  assert.equal(execution({ issue: make(1, "text"), all: [], plan }).from, "plan")
  const none = execution({ issue: make(1, "text"), all: [], plan: null })
  assert.deepEqual([none.from, none.steps], [null, []])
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

test("paragraph: every line is a sentence, in both languages", () => {
  const of = (...lines: string[]) => paragraph(lines.map((text) => ({ text, done: null })))
  assert.equal(of("Each fix links an entry", "The bench has 30 cases.", "Is it live?"), "Each fix links an entry. The bench has 30 cases. Is it live?")
  assert.equal(of("الأول؛", "هل اكتمل؟"), "الأول. هل اكتمل؟")
  assert.equal(of(), "")
})
