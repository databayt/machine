// node --test src/components/mathematics/split-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { byScore, split } from "./split-pure.ts"

const S = { A: 300, B: 500, C: 800, D: 1000 }

test("split: equal parts until each salary is met, as kun's ledger pays the worked example", () => {
  const want: [number, number[], number][] = [
    [800, [200, 200, 200, 200], 0],
    [1600, [300, 433.33, 433.33, 433.33], 0],
    [2200, [300, 500, 700, 700], 0],
    [2600, [300, 500, 800, 1000], 0],
    [3000, [300, 500, 800, 1000], 400],
  ]
  for (const [money, paid, above] of want) {
    const got = split(money, S)
    assert.deepEqual(Object.values(got.paid), paid, `${money}`)
    assert.equal(got.above, above, `${money}`)
  }
  assert.deepEqual(split(3000, S).met, ["A", "B", "C", "D"])
})

test("split: no money pays nobody, and a person with no written salary is named, not paid", () => {
  const zero = split(0, S)
  assert.deepEqual([Object.values(zero.paid), zero.met, zero.above], [[0, 0, 0, 0], [], 0])
  const one = split(500, { A: 300, B: 0 })
  assert.deepEqual([one.unwritten, one.paid], [["B"], { A: 300 }])
})

test("byScore: what is left is shared by score, rounded to cents", () => {
  assert.deepEqual(byScore(400, { A: 3, B: 1 }), { A: 300, B: 100 })
  assert.deepEqual(byScore(100, { A: 1, B: 1, C: 1 }), { A: 33.33, B: 33.33, C: 33.33 })
  assert.deepEqual(byScore(0, { A: 1 }), {})
  assert.deepEqual(byScore(400, {}), {})
})
