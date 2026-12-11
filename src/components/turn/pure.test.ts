// node --test src/components/turn/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { buildTurn, type TurnInput } from "./pure.ts"
import type { Case } from "../support/types.ts"

const NOW = new Date(2026, 11, 3, 9, 0).getTime()
const hoursFrom = (h: number) => new Date(NOW + h * 3_600_000).toISOString()

const kase = (id: string, dueH: number | null, waitingOn = "human") =>
  ({ id, school: "Al-Ibda", title: `case ${id}`, stage: "review", waitingOn, slaDueAt: dueH === null ? null : hoursFrom(dueH) }) as never
const task = (n: number, department: string, over: Record<string, unknown> = {}) =>
  ({ id: `databayt/kun#${n}`, number: n, title: `t${n}`, department, holder: null, assignee: undefined, kun: {}, ...over }) as never

const base: TurnInput = { isAr: false, now: NOW, login: "ali", name: "Ali Hassan", depts: ["support", "sales", "tech"], gate: null, cases: null, sales: null, view: null, update: null, linked: true }
const wave = (approved: unknown) => ({ today: { asOf: null, rows: [] }, waves: [{ wave: "w7", size: 40, approved }], metrics: {} }) as never

test("an overdue support case comes first, then at risk, then the rest", () => {
  const r = buildTurn({ ...base, cases: [kase("c3", 40), kase("c1", -30), kase("c2", 1)] })
  assert.deepEqual(r.items.map((x) => x.id), ["support:c1", "support:c2", "support:c3"])
  assert.deepEqual(r.items.map((x) => x.rank), [1, 2, 4])
  assert.match(r.items[0].why, /overdue by 30 h/)
  assert.match(r.items[1].why, /due in 1 h/)
})

test("a case the agent still holds, with time to spare, does not appear", () => {
  assert.equal(buildTurn({ ...base, cases: [kase("c1", 40, "agent")] }).items.length, 0)
})

test("only the profile's departments contribute", () => {
  const r = buildTurn({ ...base, depts: ["tech"], cases: [kase("c1", -1)], sales: wave(null) })
  assert.equal(r.items.length, 0)
})

test("an unapproved wave appears; an approved one does not", () => {
  const open = buildTurn({ ...base, sales: wave(null) })
  assert.equal(open.items[0].id, "sales:wave:w7")
  assert.match(open.items[0].title, /Approve wave w7 \(40 schools\)/)
  assert.equal(open.items[0].rank, 3)
  assert.equal(buildTurn({ ...base, sales: wave({ by: "a", at: "x" }) }).items.length, 0)
})

test("today's touches make one item", () => {
  const s = { today: { asOf: null, rows: [{}, {}] }, waves: [], metrics: {} } as never
  assert.equal(buildTurn({ ...base, sales: s }).items[0].title, "2 touches due today")
})

test("a red setup gate leads; an empty name adds the name item", () => {
  const gate = { level: "red", failing: ["a", "b"] } as never
  const r = buildTurn({ ...base, gate, name: "", cases: [kase("c1", -1)] })
  assert.deepEqual(r.items.map((x) => x.id), ["setup", "support:c1", "name"])
  assert.equal(r.items[0].dept, "support")
  assert.equal(r.items[2].dept, "")
  assert.equal(r.items[2].prompt, "")
  assert.equal(buildTurn({ ...base, name: null }).items.length, 0)
})

test("issues: held or assigned only, in my departments", () => {
  const view = {
    mine: [task(1, "tech", { holder: "ali" })],
    board: [task(2, "tech", { assignee: "ali" }), task(3, "tech"), task(4, "video", { assignee: "ali" }), task(5, "tech", { holder: "omar" })],
  }
  const r = buildTurn({ ...base, view })
  assert.deepEqual(r.items.map((x) => x.id), ["issue:databayt/kun#2", "issue:databayt/kun#1"])
  assert.deepEqual(r.items.map((x) => x.rank), [3, 4])
  assert.equal(r.items[0].title, "#2 t2")
})

test("equal ranks order by due date, null last, then id", () => {
  const view = { mine: [task(1, "tech", { holder: "ali" }), task(2, "tech", { holder: "ali", kun: { due: "2026-12-05" } }), task(3, "tech", { holder: "ali", kun: { due: "2026-12-04" } })], board: [] }
  assert.deepEqual(buildTurn({ ...base, view }).items.map((x) => x.id), ["issue:databayt/kun#3", "issue:databayt/kun#2", "issue:databayt/kun#1"])
})

test("at most three show; the rest count as more", () => {
  const r = buildTurn({ ...base, cases: [kase("a", -1), kase("b", -2), kase("c", -3), kase("d", -4), kase("e", 50)] })
  assert.equal(r.items.length, 3)
  assert.equal(r.more, 2)
  assert.match(r.greeting, /5 for you/)
})

test("greeting: time of day, first name, count; Arabic too", () => {
  assert.equal(buildTurn(base).greeting, "Good morning, Ali")
  assert.equal(buildTurn({ ...base, now: new Date(2026, 11, 3, 14).getTime() }).greeting, "Good afternoon, Ali")
  assert.equal(buildTurn({ ...base, now: new Date(2026, 11, 3, 20).getTime(), name: "" }).greeting.startsWith("Good evening, ali"), true)
  const ar = buildTurn({ ...base, isAr: true, cases: [kase("c1", -1)] })
  assert.equal(ar.greeting, "صباح الخير، Ali — 1 لك")
  assert.equal(buildTurn({ ...base, isAr: true, now: new Date(2026, 11, 3, 15).getTime(), name: null, login: null }).greeting, "مساء الخير")
  assert.match(ar.items[0].why, /متأخر/)
})

test("an overdue open case shows even when the agent still holds it", () => {
  const now = Date.parse("2026-12-03T12:00:00Z")
  const c = { id: "c1", school: "alabidae", issue: null, url: null, title: "mic", topic: "other", stage: "draft", lane: "claude", tier: null, openedAt: null, slaDueAt: "2026-12-02T06:00:00Z", waitingOn: "agent", draftPath: null, updatedAt: null, sendRequested: false, closedBy: null, quality: null } as unknown as Case
  const r = buildTurn({ isAr: false, now, login: "a", name: "A", depts: ["support"], gate: null, cases: [c], sales: null, view: null, update: null, linked: true })
  assert.equal(r.items[0]?.id, "support:c1")
  assert.equal(r.items[0]?.rank, 1)
})

test("an unlinked machine leads, then the update; a staged update asks only for a restart", () => {
  const r = buildTurn({ ...base, linked: false, update: { staged: true, version: "0.3.1", current: "0.3.0", notes: null }, cases: [kase("c1", 40)] })
  assert.deepEqual(r.items.map((x) => x.kind), ["link", "update", "support"])
  assert.equal(r.items[1].title, "Restart to finish Kun 0.3.1")
  const install = buildTurn({ ...base, update: { staged: false, version: "0.3.1", current: "0.3.0", notes: null } })
  assert.equal(install.items[0].title, "Install Kun 0.3.1")
  assert.equal(buildTurn({ ...base, linked: null }).items.length, 0)
})

const card = (level: "green" | "orange" | "red" | "unknown", missing = 0) =>
  ({ id: "claude", kind: "lane", level, missing: Array.from({ length: missing }, (_, n) => ({ id: `s${n}`, title: { ar: "", en: "" }, stage: "x" })) }) as never

test("a newcomer (a red card) sees the setup rows instead of the usual items", () => {
  const r = buildTurn({ ...base, cases: [kase("c1", -30)], cards: [card("red", 2)], department: "support", update: { version: "9.9.9", current: "0.1.0", staged: false } as never })
  assert.deepEqual(r.items.map((x) => x.id), ["do:run", "do:update-app"])
  assert.ok(r.items.every((x) => x.kind === "do" && x.action))
  assert.equal(r.items[0].title, "Finish setup (2 steps left)")
})

test("no department makes a newcomer even with green cards; a ready person keeps the usual items", () => {
  assert.deepEqual(buildTurn({ ...base, cards: [card("green")], department: "" }).items.map((x) => x.id), ["do:open:settings", "do:update-app"])
  const ready = buildTurn({ ...base, cards: [card("green")], department: "support", cases: [kase("c1", -30)] })
  assert.deepEqual(ready.items.map((x) => x.id), ["support:c1"])
})

test("while the cards or the department are unknown nothing changes", () => {
  assert.deepEqual(buildTurn({ ...base, cards: null, department: null, cases: [kase("c1", -30)] }).items.map((x) => x.id), ["support:c1"])
  assert.deepEqual(buildTurn({ ...base, cards: [card("red", 1)], department: null, cases: [kase("c1", -30)] }).items.map((x) => x.id), ["support:c1"])
})
