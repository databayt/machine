// node --test (Node strips the types; no runner dependency).
import assert from "node:assert/strict"
import { test } from "node:test"

import { filterIssues, mergeIssues, paintedLabels, priorityOf, sortIssues, type GhIssue } from "./issues.ts"
import type { Task } from "./types.ts"

const gh = (repo: string, number: number, extra: Partial<GhIssue> = {}): GhIssue => ({
  repo,
  number,
  title: `gh ${repo}#${number}`,
  url: `https://github.com/databayt/${repo}/issues/${number}`,
  labels: ["sales"],
  assignees: [],
  updatedAt: "2026-11-30T00:00:00Z",
  body: "",
  author: null,
  createdAt: "2026-11-29T00:00:00Z",
  authorAssociation: "",
  ...extra,
})
const task = (repo: string, number: number, holder: string | null = null) =>
  ({
    id: `databayt/${repo}#${number}`,
    repo,
    number,
    title: `kun ${repo}#${number}`,
    url: "u",
    department: "sales",
    holder,
    priority: 1,
    updatedAt: "2026-11-01T00:00:00Z",
    body: "",
  }) as unknown as Task

test("one entry per repo#number, gh's text wins and kun's id is kept", () => {
  const out = mergeIssues([gh("kun", 1), gh("hogwarts", 2)], [task("kun", 1), task("mkan", 3, "ali")])
  assert.deepEqual(
    out.map((i) => i.key),
    ["kun#1", "hogwarts#2", "mkan#3"],
  )
  assert.equal(out[0].title, "gh kun#1")
  assert.equal(out[0].taskId, "databayt/kun#1")
  assert.equal(out[1].taskId, null)
  assert.equal(out[2].title, "kun mkan#3")
  assert.equal(out[2].assignees[0].login, "ali")
})

test("no gh, kun alone still fills the banner; neither is empty", () => {
  assert.equal(mergeIssues([], [task("kun", 4)]).length, 1)
  assert.deepEqual(mergeIssues([], []), [])
})

test("a repeated gh row is dropped", () => {
  assert.equal(mergeIssues([gh("kun", 1), gh("kun", 1)], []).length, 1)
})

test("priorityOf reads P0..P3 in every label spelling", () => {
  assert.equal(priorityOf(["sales", "P2"]), 2)
  assert.equal(priorityOf(["P0-critical"]), 0)
  assert.equal(priorityOf(["priority/p1"]), 1)
  assert.equal(priorityOf(["priority:P3"]), 3)
  assert.equal(priorityOf(["P3", "P1"]), 1)
  assert.equal(priorityOf(["dept:p1x", "P4", "pipeline", "bug"]), null)
  assert.equal(priorityOf([]), null)
})

test("sortIssues: priority, none last, newest update, then key", () => {
  const mk = (repo: string, n: number, labels: string[], updatedAt: string) => mergeIssues([gh(repo, n, { labels, updatedAt })], [])[0]
  const list = [
    mk("a", 1, [], "2026-12-05T00:00:00Z"),
    mk("a", 2, ["P1"], "2026-12-01T00:00:00Z"),
    mk("a", 3, ["P1"], "2026-12-03T00:00:00Z"),
    mk("a", 4, ["priority/p0"], "2026-11-01T00:00:00Z"),
    mk("b", 5, ["P1"], "2026-12-03T00:00:00Z"),
  ]
  assert.deepEqual(sortIssues(list).map((i) => i.key), ["a#4", "a#3", "b#5", "a#2", "a#1"])
  assert.equal(list[0].key, "a#1", "the input is not reordered")
})

test("filterIssues: all, mine (case-insensitive), free", () => {
  const p = (login: string) => ({ login, avatar: "" })
  const list = [gh("k", 1, { assignees: [p("Ali")] }), gh("k", 2), gh("k", 3, { assignees: [p("sam"), p("ali")] })]
  assert.equal(filterIssues(list, "all", "ali").length, 3)
  assert.deepEqual(filterIssues(list, "mine", "ali").map((i) => i.number), [1, 3])
  assert.deepEqual(filterIssues(list, "free", "ali").map((i) => i.number), [2])
  assert.deepEqual(filterIssues(list, "mine", null), [])
})

test("a kun task's createdAt is the API's when it has one, else its updatedAt", () => {
  const withDate = { ...task("kun", 5), createdAt: "2026-10-01T00:00:00Z" } as unknown as Task
  assert.equal(mergeIssues([], [withDate])[0].createdAt, "2026-10-01T00:00:00Z")
  assert.equal(mergeIssues([], [task("kun", 6)])[0].createdAt, "2026-11-01T00:00:00Z")
})

test("a label keeps its GitHub colour, and one without a known colour is grey", () => {
  const p1 = { name: "P1", color: "#d93f0b", light: false }
  assert.deepEqual(paintedLabels({ labels: ["P1", "auto"], labelColors: [p1] }), [p1, { name: "auto", color: "#ededed", light: true }])
  assert.deepEqual(paintedLabels({ labels: ["auto"] }), [{ name: "auto", color: "#ededed", light: true }])
})
