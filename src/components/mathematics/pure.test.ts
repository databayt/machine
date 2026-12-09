import assert from "node:assert/strict"
import { test } from "node:test"

import { buildWeeks, chain, entriesOf, GENESIS, levelOf, monthStarts, parseContributions, score, share, sha256, verify } from "./pure.ts"

const W = { point: 1, review: 0.5, pullRequest: 0.5, issue: 0.25, commit: 0.1 }

test("sha256 matches the known digest of 'abc'", async () => {
  assert.equal(await sha256("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
})

test("levelOf: none is 0, then quartiles of the busiest day", () => {
  assert.deepEqual([0, 1, 5, 6, 10, 11, 20].map((c) => levelOf(c, 20)), [0, 1, 1, 2, 2, 3, 4])
  assert.equal(levelOf(3, 0), 0)
})

test("buildWeeks: Sunday-first columns, padded edges, empty data is an honest grid", () => {
  const weeks = buildWeeks([{ date: "2026-01-02", count: 4 }], 2026, "2026-01-10")
  assert.ok(weeks.every((w) => w.length === 7))
  assert.deepEqual(weeks[0].map((c) => c?.date ?? null), [null, null, null, null, "2026-01-01", "2026-01-02", "2026-01-03"])
  assert.equal(weeks[0][5]?.level, 4)
  assert.equal(weeks[1][1]?.date, "2026-01-05")
  assert.equal(weeks.flat().filter(Boolean).length, 10) // stops at today
  const empty = buildWeeks([], 2025, "2026-06-01")
  assert.equal(empty.flat().filter(Boolean).length, 365)
  assert.ok(empty.flat().every((c) => !c || c.level === 0))
})

test("monthStarts: one mark per month, in column order", () => {
  const m = monthStarts(buildWeeks([], 2025, "2026-06-01"))
  assert.deepEqual(m.map((x) => x.month), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
  assert.ok(m.every((x, i) => i === 0 || x.col >= m[i - 1].col))
})

test("score and share", () => {
  assert.equal(score(10, { commits: 20, issues: 4, pull_requests: 2, reviews: 6 }, W), 10 + 3 + 1 + 1 + 2)
  assert.equal(score(3, null, W), 3)
  assert.deepEqual(share(5, 20, 1000), { fraction: 0.25, amount: 250 })
  assert.deepEqual(share(5, 20, 0), { fraction: 0.25, amount: 0 })
  assert.deepEqual(share(0, 20, 1000), { fraction: 0, amount: 0 })
  assert.deepEqual(share(5, 0, 1000), { fraction: 0, amount: 0 })
})

const summary = {
  all: {
    people: {
      sara: { name: "Sara", tasks: [{ issue: "kun#10", rate: 4, share: 2 }, { issue: "kun#2", rate: 3, share: 3 }] },
      abdout: { name: "Abdout", tasks: [{ issue: "kun#10", rate: 4, share: 2 }] },
    },
  },
}

test("entriesOf: one line per person per task, in a fixed order", () => {
  const e = entriesOf(summary)
  assert.deepEqual(e.map((x) => `${x.n} ${x.issue} ${x.login}`), ["1 kun#2 sara", "2 kun#10 abdout", "3 kun#10 sara"])
  assert.deepEqual(entriesOf(null), [])
  assert.deepEqual(entriesOf({ all: { people: { x: { tasks: [{ rate: 1 }] } } } }), [])
})

test("chain links each hash to the one before and verify accepts it", async () => {
  const lines = await chain(entriesOf(summary))
  assert.equal(lines.length, 3)
  assert.notEqual(lines[0].hash, GENESIS)
  const again = await chain(entriesOf(summary))
  assert.deepEqual(lines, again)
  const v = await verify(lines)
  assert.deepEqual(v, { ok: true, head: lines[2].hash })
  assert.deepEqual(await verify([]), { ok: true, head: GENESIS })
})

test("verify names the first line that was changed", async () => {
  const lines = await chain(entriesOf(summary))
  const tampered = lines.map((l, i) => (i === 1 ? { ...l, share: 99 } : l))
  assert.deepEqual(await verify(tampered), { ok: false, n: 2 })
  const swapped = [lines[1], lines[0], lines[2]]
  assert.equal((await verify(swapped)).ok, false)
})

test("parseContributions reads the command's answer tolerantly", () => {
  assert.equal(parseContributions(null), null)
  assert.equal(parseContributions({ days: "x" }), null)
  const c = parseContributions({ login: "a", year: 2026, days: [{ date: "2026-01-01", count: 2 }, { nope: 1 }], commits: 5, repos: [{ repo: "databayt/kun", count: 4 }, {}] })
  assert.deepEqual(c?.days, [{ date: "2026-01-01", count: 2 }])
  assert.equal(c?.commits, 5)
  assert.equal(c?.reviews, 0)
  assert.deepEqual(c?.repos, [{ repo: "databayt/kun", count: 4 }])
})
