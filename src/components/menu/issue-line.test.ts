import assert from "node:assert/strict"
import { test } from "node:test"

import { issuePrompt, parseKunLine } from "./issue-line.ts"

test("reads a real generated line", () => {
  const body = "## Steps\n- [ ] a\n\n<!-- kun: task=s3-tech-1; repos=hogwarts; items=; after=; formula=tech.repo.check; weight=2; due=; crm= -->"
  assert.deepEqual(parseKunLine(body), {
    task: "s3-tech-1",
    formula: "tech.repo.check",
    repos: ["hogwarts"],
    items: [],
    after: [],
    parent: null,
    weight: 2,
    due: null,
  })
})

test("comma lists and a due date", () => {
  const l = parseKunLine("<!-- kun: task=t; repos=kun, hogwarts ,mkan; items=a,b; formula=x.y; weight=1.5; due=2026-12-09 -->")
  assert.deepEqual(l.repos, ["kun", "hogwarts", "mkan"])
  assert.deepEqual(l.items, ["a", "b"])
  assert.equal(l.weight, 1.5)
  assert.equal(l.due, "2026-12-09")
})

test("no line, or only the toolkit comment: everything empty", () => {
  const empty = { task: null, formula: null, repos: [], items: [], after: [], parent: null, weight: null, due: null }
  assert.deepEqual(parseKunLine("just text"), empty)
  assert.deepEqual(parseKunLine(null), empty)
  assert.deepEqual(parseKunLine('<!-- kun-toolkit: {"a":1} -->'), empty)
})

test("a bad weight is null", () => {
  assert.equal(parseKunLine("<!-- kun: weight=abc; formula=f -->").weight, null)
})

test("issuePrompt names the issue and trims the title", () => {
  assert.equal(issuePrompt({ repo: "kun", number: 3, title: "  a   b " }), "Fix databayt/kun#3: a b")
  assert.ok(issuePrompt({ repo: "kun", number: 3, title: "x".repeat(300) }).endsWith("…"))
})
