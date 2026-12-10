import assert from "node:assert/strict"
import { test } from "node:test"

import { brandForRepo } from "./brand-pick.ts"

const o = (value: string, en = value) => ({ value, label: { en, ar: value } })
const opts = [o("balqalam", "Balqalam"), o("mkan", "Mkan"), o("databayt", "Databayt"), o("kun", "Kun")]

test("a repo that matches an option's value or label picks it, ignoring case", () => {
  assert.equal(brandForRepo(opts, "Kun"), "kun")
  assert.equal(brandForRepo(opts, "MKAN"), "mkan")
  assert.equal(brandForRepo(opts, "balqalam"), "balqalam")
})

test("no match: hogwarts is balqalam, anything else databayt", () => {
  assert.equal(brandForRepo(opts, "hogwarts"), "balqalam")
  assert.equal(brandForRepo(opts, "souq"), "databayt")
  assert.equal(brandForRepo(opts, ""), "databayt")
  assert.equal(brandForRepo([o("kun")], "hogwarts"), null, "nothing to pick")
})
