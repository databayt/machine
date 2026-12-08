import assert from "node:assert/strict"
import { test } from "node:test"

import { getRefineTarget, routeRefine, setRefineTarget, type RefineTarget } from "./refine-target.ts"

const target: RefineTarget = { id: "cm0abc", brand: "balqalam", label: "Balqalam", turn: 2, dept: "marketing" }

test("with no draft attached every message goes to the agent", () => {
  assert.deepEqual(routeRefine("write a post", null, "marketing"), { kind: "agent" })
  assert.deepEqual(routeRefine("hi", null, "marketing"), { kind: "agent" })
})

test("with a draft attached the message is the change, trimmed, and never the agent's", () => {
  assert.deepEqual(routeRefine("  make it shorter  ", target, "marketing"), { kind: "refine", body: { parentId: "cm0abc", instruction: "make it shorter" } })
  assert.equal(routeRefine("ab", target, "marketing").kind, "short", "under 3: the words stay in the box")
  assert.equal(routeRefine("x".repeat(1001), target, "marketing").kind, "short")
  assert.equal(routeRefine("x".repeat(1000), target, "marketing").kind, "refine")
  assert.equal(routeRefine("   ", target, "marketing").kind, "short")
})

test("another department sends normally, and letting go restores normal sending", () => {
  assert.deepEqual(routeRefine("make it shorter", target, "sales"), { kind: "agent" })
  setRefineTarget(target)
  assert.equal(getRefineTarget()?.id, "cm0abc")
  assert.equal(routeRefine("make it shorter", getRefineTarget(), "marketing").kind, "refine")
  setRefineTarget(null)
  assert.deepEqual(routeRefine("make it shorter", getRefineTarget(), "marketing"), { kind: "agent" })
})
