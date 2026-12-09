// node --test src/components/mathematics/score.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { score, share } from "./score.ts"

const W = { point: 1, review: 0.5, pullRequest: 0.5, issue: 0.25, commit: 0.1 }

test("score and share", () => {
  assert.equal(score(10, { commits: 20, issues: 4, pull_requests: 2, reviews: 6 }, W), 10 + 3 + 1 + 1 + 2)
  assert.equal(score(3, null, W), 3)
  assert.deepEqual(share(5, 20, 1000), { fraction: 0.25, amount: 250 })
  assert.deepEqual(share(5, 20, 0), { fraction: 0.25, amount: 0 })
  assert.deepEqual(share(0, 20, 1000), { fraction: 0, amount: 0 })
  assert.deepEqual(share(5, 0, 1000), { fraction: 0, amount: 0 })
})
