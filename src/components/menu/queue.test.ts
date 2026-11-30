// node --test src/components/menu/queue.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import type { Task } from "../tasks/types.ts"
import { groups, MAX_CARDS, upcoming } from "./queue.ts"

const task = (n: number, over: Partial<Task> = {}): Task => ({
  id: `databayt/hogwarts#${n}`,
  repo: "hogwarts",
  number: n,
  title: `t${n}`,
  url: "",
  department: "tech",
  status: "todo",
  holder: null,
  priority: null,
  sprint: null,
  order: n,
  auto: false,
  kun: { repos: [], items: [], after: [], driver: null },
  afterOpen: [],
  body: "",
  updatedAt: "",
  points: null,
  private: false,
  ...over,
})

test("my orders come right after what I hold, even from another department", () => {
  const order = task(9, { department: "video", assignee: "sedon", film: "databayt/hogwarts#2", formula: "video.order.blender" })
  const view = { mine: [task(1, { holder: "sedon" })], board: [task(3), order, task(4, { holder: "ali" })] }
  assert.deepEqual(upcoming(view, "sedon").map((t) => t.number), [1, 9, 3, 4])
  // For someone else the order is just another card on the board, in queue order.
  assert.deepEqual(upcoming({ mine: [], board: view.board }, "ali").map((t) => t.number), [3, 9, 4])
})

test("an order that arrives in mine is listed once", () => {
  const order = task(9, { assignee: "sedon" })
  assert.deepEqual(upcoming({ mine: [order], board: [order, task(2)] }, "sedon").map((t) => t.number), [9, 2])
})

test("an older server without the new fields still works", () => {
  const old = { ...task(5) } as Partial<Task>
  delete old.assignee
  delete old.film
  delete old.formula
  assert.deepEqual(upcoming({ mine: [], board: [old as Task] }, "sedon").map((t) => t.number), [5])
  assert.deepEqual(upcoming(null, "sedon"), [])
  assert.deepEqual(upcoming({ mine: [], board: [] }, undefined), [])
})

test("at most six cards", () => {
  const board = Array.from({ length: 10 }, (_, i) => task(i + 1))
  assert.equal(upcoming({ mine: [], board }, "x").length, MAX_CARDS)
})

const due = (n: number, date: string | undefined, over: Partial<Task> = {}) =>
  task(n, { kun: { repos: [], items: [], after: [], driver: null, due: date }, ...over })

test("groups: mine and orders for me are due, the soonest date first, undated last in queue order", () => {
  const view = {
    mine: [due(1, undefined, { holder: "sedon" }), due(2, "2026-12-10", { holder: "sedon" })],
    board: [due(3, "2026-12-01", { assignee: "sedon" }), due(4, undefined, { assignee: "sedon" }), due(5, "2026-11-20"), task(6, { holder: "ali" })],
  }
  const g = groups(view, "sedon")
  assert.deepEqual(g.due.map((t) => t.number), [3, 2, 1, 4])
  assert.deepEqual(g.queued.map((t) => t.number), [5, 6])
})

test("groups: an issue is in one group only, each group has a cap, no view is empty", () => {
  const order = task(9, { assignee: "sedon" })
  const g = groups({ mine: [order], board: [order, task(2)] }, "sedon")
  assert.deepEqual([g.due.length, g.queued.length], [1, 1])
  const board = Array.from({ length: 10 }, (_, i) => task(i + 1))
  assert.equal(groups({ mine: [], board }, "x").queued.length, MAX_CARDS)
  assert.deepEqual(groups(null, "x"), { due: [], queued: [] })
  // Nobody signed in: nothing is mine.
  assert.equal(groups({ mine: [], board }, undefined).due.length, 0)
})

test("groups: a date that does not parse counts as none", () => {
  const g = groups({ mine: [due(1, "soon", { holder: "x" }), due(2, "2026-12-01", { holder: "x" })], board: [] }, "x")
  assert.deepEqual(g.due.map((t) => t.number), [2, 1])
})
