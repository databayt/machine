// node --test src/components/needs/red.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import type { DeliveryView, RepoView } from "../delivery/types.ts"
import { redRows, redTitle } from "./red.ts"

const main = { workflow: "ci", state: "green", since: null, url: null, runs: 1, passed: 1, passRate: 1, hoursRed: 0 } as const
const pulls = { merged: 0, medianLines: null, over400: null, medianOpenToMergeMinutes: null, open: 0, oldestOpenHours: null, tiers: { ship: 0, show: 0, ask: 0, none: 0 } }
const repo = (name: string, m: Partial<RepoView["main"]>): RepoView => ({ repo: name, flow: "main-only", main: { ...main, ...m }, pulls, dora: null, error: null, redForHours: null })
const view = (repos: RepoView[]): DeliveryView => ({ generatedAt: "2026-12-15T10:00:00Z", windowDays: 30, repos, red: 0 })

test("only a red main becomes a row, with the run url and the time it turned red", () => {
  const rows = redRows(view([repo("hogwarts", { state: "red", since: "2026-12-15T07:00:00Z", url: "https://github.com/databayt/hogwarts/actions/runs/9" }), repo("mkan", {}), repo("kun", { state: "running" })]))
  assert.equal(rows.length, 1)
  assert.deepEqual(rows[0], { id: "main-red:hogwarts", kind: "main-red", title: "hogwarts", source: "hogwarts", at: 1_797_318_000, url: "https://github.com/databayt/hogwarts/actions/runs/9" })
})

test("an unknown time is 0, and a url that is not https is dropped", () => {
  const [r] = redRows(view([repo("x", { state: "red", url: "javascript:alert(1)" })]))
  assert.equal(r.at, 0)
  assert.equal(r.url, undefined)
})

test("no repos, no rows", () => {
  assert.deepEqual(redRows(view([])), [])
})

test("the title says which repo and for how long, in both languages", () => {
  const [r] = redRows(view([repo("hogwarts", { state: "red", since: "2026-12-15T07:00:00Z" })]))
  const now = Date.parse("2026-12-15T10:00:00Z")
  assert.equal(redTitle(r, now, false), "main is red in hogwarts, for 3 h")
  assert.equal(redTitle(r, now, true), "الفرع الرئيسي أحمر في hogwarts، منذ 3 س")
  assert.equal(redTitle({ ...r, at: 0 }, now, false), "main is red in hogwarts")
})
