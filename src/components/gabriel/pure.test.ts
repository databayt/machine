// node --test src/components/gabriel/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { LANES, laneLabel, planWorthy, stateLabel } from "./pure.ts"

test("two departments scoring 2 or more is worth a plan", () => {
  assert.equal(planWorthy("launch the new page", { tech: 3, marketing: 2, sales: 0 }), true)
  assert.equal(planWorthy("launch the new page", { tech: 3, marketing: 1 }), false)
  assert.equal(planWorthy("launch the new page", { tech: 5 }), false)
  assert.equal(planWorthy("launch the new page", null), false)
})

test("wording that addresses several workers is worth a plan", () => {
  assert.equal(planWorthy("Have one agent audit the site and another write the copy", null), true)
  assert.equal(planWorthy("Have Marketing draft the post and Technology fix the page", null), true)
  assert.equal(planWorthy("Coordinate the launch across the team", null), true)
  assert.equal(planWorthy("bring me one consolidated report", null), true)
  assert.equal(planWorthy("نسّق الإطلاق بين الفريقين", null), true)
  assert.equal(planWorthy("أريد خطة موحدة للإطلاق", null), true)
  assert.equal(planWorthy("قسم التسويق يكتب المنشور وقسم التقنية يصلح الصفحة", null), true)
})

test("an ordinary single request is not", () => {
  assert.equal(planWorthy("fix the login bug on the Windows build", { tech: 4, marketing: 0 }), false)
  assert.equal(planWorthy("write a post about the launch and a caption", { marketing: 4 }), false)
  assert.equal(planWorthy("one agent is enough for this", null), false)
  assert.equal(planWorthy("", null), false)
  assert.equal(planWorthy("اكتب منشورا عن الإطلاق", { marketing: 3 }), false)
})

test("the six states read in both languages; unknown ones as they are", () => {
  for (const s of ["closed", "needs-owner", "running", "review", "blocked", "ready"]) {
    assert.ok(stateLabel(s, false).length > 0)
    assert.ok(stateLabel(s, true).length > 0)
    assert.notEqual(stateLabel(s, true), stateLabel(s, false))
  }
  assert.equal(stateLabel("running", false), "running")
  assert.equal(stateLabel("weird", true), "weird")
})

test("every lane has words in both languages, and an unknown one is shown as it is", () => {
  for (const l of LANES) assert.ok(laneLabel(l, false) !== l && laneLabel(l, true) !== laneLabel(l, false), l)
  assert.equal(laneLabel("judge", true), "judge")
})
