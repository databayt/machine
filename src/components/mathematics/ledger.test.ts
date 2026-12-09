// node --test src/components/mathematics/ledger.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { chain, entriesOf, GENESIS, sha256, verify } from "./ledger.ts"

test("sha256 matches the known digest of 'abc'", async () => {
  assert.equal(await sha256("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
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
