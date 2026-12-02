// node --test src/components/menu/spotlight.test.ts (Node strips the types; no runner dependency).
import assert from "node:assert/strict"
import { test } from "node:test"

import type { Task } from "../tasks/types.ts"
import { bannerTask, pointCount, rankSpotlight, SENTENCE_MAX, type SpotlightInput } from "./spotlight.ts"

const task = (n: number, over: Partial<Task> = {}): Task => ({
  id: `databayt/kun#${n}`,
  repo: "kun",
  number: n,
  title: `Task ${n}`,
  url: "",
  department: "sales",
  status: "todo",
  holder: null,
  priority: null,
  sprint: "Sprint 14",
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

const view = (tasks: Task[], readiness: Record<string, { state: "ready" | "missing" | "blocked"; missing: string[]; doctorExtras?: number; doctorChecking?: boolean }> = {}) =>
  ({
    sprint: { title: "Sprint 14", goal: "Close three pilots", endsAt: null, number: 14, start: null, goals: [] },
    mine: [],
    board: tasks,
    inProgress: 0,
    wipLimit: 2,
    readiness,
  }) as unknown as SpotlightInput["view"]

const base = (over: Partial<SpotlightInput>): SpotlightInput => ({
  lang: "en",
  view: null,
  tasks: [],
  login: "me",
  unread: 0,
  health: null,
  ...over,
})

test("not connected: the banner still says so", () => {
  assert.deepEqual(rankSpotlight(base({})).map((i) => i.kind), ["connect"])
})

test("nothing to say: connected, no tasks, no lanes, nothing to know", () => {
  const view = { sprint: null, mine: [], board: [], inProgress: 0, wipLimit: 1, readiness: {} }
  assert.deepEqual(rankSpotlight(base({ view: view as unknown as SpotlightInput["view"] })), [])
})

test("a task to act on is the whole banner: one item, the one I hold first", () => {
  const held = task(1, { holder: "me" })
  const p0 = task(3, { priority: 0 })
  const v = view([held, p0], { [held.id]: { state: "ready", missing: [] }, [p0.id]: { state: "ready", missing: [] } })
  const input = base({ view: v, tasks: [p0, held], unread: 2 })
  const out = rankSpotlight(input)
  assert.deepEqual(out.map((i) => i.kind), ["continue"])
  assert.equal(out[0].taskId, held.id)
  assert.equal(bannerTask(input)?.id, held.id)
})

test("then the one made for me, unless someone else holds it", () => {
  const free = task(2, { priority: 0 })
  const mine = task(5, { assignee: "me" })
  const taken = task(4, { assignee: "me", holder: "ali" })
  const v = view([free, taken, mine], { [free.id]: { state: "ready", missing: [] }, [mine.id]: { state: "ready", missing: [] } })
  const out = rankSpotlight(base({ view: v, tasks: [free, taken, mine] }))
  assert.equal(out.length, 1)
  assert.equal(out[0].taskId, mine.id)
  assert.match(out[0].template, /made for you/)
  assert.equal(bannerTask(base({ view: v, tasks: [free, taken] }))?.id, free.id)
})

test("then the first free ready task, P0 first", () => {
  const p1 = task(2, { priority: 1 })
  const p0 = task(3, { priority: 0 })
  const far = task(4)
  const v = view([p1, p0, far], {
    [p1.id]: { state: "ready", missing: [] },
    [p0.id]: { state: "ready", missing: [] },
    [far.id]: { state: "missing", missing: ["repo:hogwarts"] },
  })
  const out = rankSpotlight(base({ view: v, tasks: [p1, p0, far] }))
  assert.deepEqual(out.map((i) => i.kind), ["start"])
  assert.equal(out[0].taskId, p0.id)
})

test("a missing repo becomes one Clone item pointing at Repos, only when no task is ready", () => {
  const a = task(5)
  const b = task(6)
  const v = view([a, b], {
    [a.id]: { state: "missing", missing: ["repo:hogwarts"] },
    [b.id]: { state: "missing", missing: ["repo:hogwarts"] },
  })
  const out = rankSpotlight(base({ view: v, tasks: [a, b] }))
  assert.equal(out.length, 1)
  assert.equal(out[0].kind, "clone")
  assert.equal(out[0].mark, "hogwarts")
  assert.equal(out[0].href, "/setup/?stage=repos&step=all")
  assert.match(out[0].template, /#5\b/)
  assert.equal(bannerTask(base({ view: v, tasks: [a, b] }))?.id, a.id)
})

test("points ride in the sentence, in both languages", () => {
  const t = task(7, { holder: "me", points: 3 })
  const v = view([t], { [t.id]: { state: "ready", missing: [] } })
  assert.match(rankSpotlight(base({ view: v, tasks: [t] }))[0].template, /3 points, it's yours/)
  assert.match(rankSpotlight(base({ lang: "ar", view: v, tasks: [t] }))[0].template, /3 نقاط، المهمة لك/)
  assert.deepEqual([1, 2, 3, 10, 11].map((n) => pointCount(n, true)), ["نقطة واحدة", "نقطتان", "3 نقاط", "10 نقاط", "11 نقطة"])
  assert.deepEqual([1, 5].map((n) => pointCount(n, false)), ["1 point", "5 points"])
  // No points, no clause.
  const none = task(8, { holder: "me" })
  assert.match(rankSpotlight(base({ view: view([none]), tasks: [none] }))[0].template, /; it's yours this sprint\./)
})

test("tasks held by someone else, and blocked ones, are not offered", () => {
  const other = task(7, { holder: "ali" })
  const blocked = task(8, { afterOpen: ["databayt/kun#1"] })
  const v = view([other, blocked], { [blocked.id]: { state: "blocked", missing: ["after:databayt/kun#1"] } })
  assert.deepEqual(rankSpotlight(base({ view: v, tasks: [other, blocked] })).map((i) => i.kind), ["sprint"])
})

test("unread notes and unhealed health; healed or ok items stay out", () => {
  const health = {
    checkedAt: "",
    items: [
      { key: "disk", ok: true, detail: "fine", healed: false },
      { key: "kun", ok: false, detail: "Kun is 3 commits behind", healed: false },
      { key: "driver", ok: false, detail: "fixed", healed: true },
    ],
  }
  const out = rankSpotlight(base({ view: view([]), unread: 1, health }))
  assert.deepEqual(out.map((i) => i.kind), ["sprint", "notes", "health"])
  assert.equal(out[1].mark, "1 note")
  assert.equal(out[2].href, "/engine/")
  assert.equal(out[2].mark, "Kun is 3 commits behind")
})

test("titles cannot reopen the emphasis; Arabic templates; dedupe", () => {
  const t = task(9, { title: "Fix **bold** {mark}" })
  const v = view([t], { [t.id]: { state: "ready", missing: [] } })
  const [first] = rankSpotlight(base({ lang: "ar", view: v, tasks: [t, t] }))
  assert.equal(first.template.split("**").length, 3)
  assert.ok(!first.template.includes("Fix **"))
  assert.match(first.template, /^\*\*ابدأ/)
  assert.equal(rankSpotlight(base({ view: v, tasks: [t, t] })).filter((i) => i.kind === "start").length, 1)
})

test("never empty: no tasks and no live sprint → the department's lanes, then connect", () => {
  const items = rankSpotlight({
    lang: "en",
    view: null,
    tasks: [],
    login: "moed",
    unread: 0,
    health: null,
    lanes: [
      { label: "Quote a school", prompt: "quote" },
      { label: "Who to follow up", prompt: "follow" },
      { label: "Find leads", prompt: "find" },
    ],
    department: "Sales",
  })
  assert.deepEqual(
    items.map((i) => i.kind),
    ["lane", "lane", "connect"],
  )
  assert.equal(items[0].mark, "Quote a school")
  assert.equal(items[2].mark, "Sales")
  assert.equal(items[2].href, "/settings/")
})

test("every sentence fits the banner's two lines", () => {
  const long = "A very long task title that goes on and on about drafting the quarterly sprint report"
  const items = rankSpotlight({
    lang: "en",
    view: { sprint: { title: "Sprint 14", goal: long, endsAt: null, number: 14, start: null, goals: [] }, mine: [], board: [], inProgress: 0, wipLimit: 1, readiness: {} } as unknown as SpotlightInput["view"],
    tasks: [],
    login: "me",
    unread: 3,
    health: null,
    lanes: [{ label: "Quote a school", prompt: "q", detail: long }],
  })
  assert.ok(items.length > 0)
  const sized = [task(11, { title: long, holder: "me", points: 11 }), task(12, { title: long, assignee: "me", points: 2 }), task(13, { title: long, points: 5 })]
  for (const lang of ["en", "ar"] as const)
    for (const t of sized) {
      const v = view([t], { [t.id]: { state: "ready", missing: [] } })
      for (const i of rankSpotlight(base({ lang, view: v, tasks: [t] }))) {
        const sentence = i.template.replace(/\*\*/g, "").replace("{mark}", i.mark)
        assert.ok(sentence.length <= SENTENCE_MAX, `${sentence.length}: ${sentence}`)
      }
    }
  for (const i of items) {
    const sentence = i.template.replace(/\*\*/g, "").replace("{mark}", i.mark)
    assert.ok(sentence.length <= SENTENCE_MAX, `${sentence.length}: ${sentence}`)
  }
})
