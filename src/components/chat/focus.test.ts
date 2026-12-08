// node --test src/components/chat/focus.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import type { BoardSprint, SprintTask } from "../pack/types.ts"
import { focusIssue, focusKey, issueRefOf, refineFocus, stationFocus, type Focus } from "./focus.ts"

const task = (over: Partial<SprintTask>): SprintTask => ({
  id: "t1",
  title: "A task",
  formula: null,
  issue: null,
  owner: null,
  points: null,
  due: null,
  state: null,
  private: false,
  ...over,
})
const sprint = (tasks: SprintTask[]): BoardSprint => ({ number: 3, title: "S3", start: "", end: "", goal: { en: "Close admissions", ar: "" }, tasks })

test("a started task is the focus, with the sprint's title when the sprint knows it", () => {
  const sp = sprint([task({ title: "Fix intake", issue: "databayt/hogwarts#485", owner: "someone" })])
  assert.deepEqual(focusIssue({ task: "databayt/hogwarts#485", sprint: sp, login: "abdout", dept: "tech" }), { ref: "databayt/hogwarts#485", title: "Fix intake" })
  assert.deepEqual(focusIssue({ task: "databayt/kun#9", sprint: null, login: "", dept: "tech" }), { ref: "databayt/kun#9", title: null })
})

test("a task that is not an issue reference is not a focus", () => {
  assert.equal(focusIssue({ task: "TASK-1", sprint: null, login: "abdout", dept: "tech" }), null)
  assert.equal(issueRefOf("databayt/a b#1"), null)
  assert.equal(issueRefOf(" databayt/kun#7 "), "databayt/kun#7")
})

test("otherwise the person's own open sprint task with an issue", () => {
  const sp = sprint([
    task({ id: "a", issue: "databayt/kun#1", owner: "other" }),
    task({ id: "b", issue: "databayt/kun#2", owner: "Abdout", state: "done" }),
    task({ id: "c", owner: "abdout" }),
    task({ id: "d", issue: "databayt/video#3", owner: "abdout", formula: "video.film.plan" }),
    task({ id: "e", issue: "databayt/kun#4", owner: "abdout", state: "in-progress", title: "Mine" }),
    task({ id: "f", issue: "databayt/kun#5", owner: "abdout" }),
  ])
  assert.deepEqual(focusIssue({ task: undefined, sprint: sp, login: "abdout", dept: "tech" }), { ref: "databayt/kun#4", title: "Mine" })
  assert.equal(focusIssue({ task: undefined, sprint: sprint([task({ issue: "databayt/kun#2", owner: "abdout", state: "Closed" })]), login: "abdout", dept: "tech" }), null)
  assert.equal(focusIssue({ task: undefined, sprint: sp, login: "", dept: "tech" }), null)
  assert.equal(focusIssue({ task: undefined, sprint: null, login: "abdout", dept: "tech" }), null)
})

const empty: Focus = { sub: "", block: "", blockPath: "", issue: null, issueTitle: null, issueLabels: null, sprintNumber: null, sprintGoal: null }

test("an empty focus sends nothing and refines nothing; a set one sends only what it has", () => {
  assert.equal(refineFocus(empty), null)
  assert.deepEqual(stationFocus(empty), { sub: null, block: null, issue: null, issueTitle: null, issueLabels: null })
  const f: Focus = { ...empty, sub: "web", block: "admission", blockPath: "src/x", issue: "databayt/kun#4", issueTitle: "Mine", sprintNumber: 3, sprintGoal: "Goal" }
  assert.deepEqual(refineFocus(f), { sub: "web", block: "admission", blockPath: "src/x", issueRef: "databayt/kun#4", issueTitle: "Mine", sprintNumber: 3, sprintGoal: "Goal" })
  // A block path without its block, and a title without its issue, are not told.
  assert.deepEqual(refineFocus({ ...empty, blockPath: "src/x", issueTitle: "t", sub: "web" }), { sub: "web", block: null, blockPath: null, issueRef: null, issueTitle: null, sprintNumber: null, sprintGoal: null })
  assert.equal(focusKey(f), "web|admission|databayt/kun#4")
  assert.notEqual(focusKey(f), focusKey({ ...f, block: "" }))
})

test("a private task is the focus by its number only", () => {
  const sp = sprint([task({ title: "A client's name", issue: "databayt/kun#7", owner: "abdout", private: true })])
  assert.deepEqual(focusIssue({ task: null, sprint: sp, login: "abdout", dept: "tech" }), { ref: "databayt/kun#7", title: null })
  assert.deepEqual(focusIssue({ task: "databayt/kun#7", sprint: sp, login: "", dept: "tech" }), { ref: "databayt/kun#7", title: null })
})
