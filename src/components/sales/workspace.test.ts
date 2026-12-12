// node --test src/components/sales/workspace.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { activeWorkspace, workspaceChoices } from "./workspace.ts"

test("hogwarts and mkan are always offered, the gear's other repo is added", () => {
  assert.deepEqual(workspaceChoices("hogwarts"), ["hogwarts", "mkan"])
  assert.deepEqual(workspaceChoices("mkan"), ["hogwarts", "mkan"])
  assert.deepEqual(workspaceChoices("kun"), ["hogwarts", "mkan", "kun"])
})

test("a pick wins while offered; none, or a stale one, falls back to the gear", () => {
  assert.equal(activeWorkspace("hogwarts", null), "hogwarts")
  assert.equal(activeWorkspace("hogwarts", "mkan"), "mkan")
  assert.equal(activeWorkspace("kun", "kun"), "kun")
  assert.equal(activeWorkspace("hogwarts", "kun"), "hogwarts")
  assert.equal(activeWorkspace("mkan", "nope"), "mkan")
})
