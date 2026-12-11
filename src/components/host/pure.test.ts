import assert from "node:assert/strict"
import { test } from "node:test"

import { noticeLine, visibility } from "./pure.ts"

test("one line covers every problem and names the agent for memory", () => {
  const line = noticeLine(
    { problems: ["disk", "memory"], free_disk_gb: 4.26, battery_pct: null, heaviest: { name: "claude", rss_mb: 900 } },
    false,
  )
  assert.equal(line, "low disk space (4.3 GB), low memory — heaviest: claude 900 MB")
})

test("the Arabic line and the empty case", () => {
  const ar = noticeLine({ problems: ["battery"], free_disk_gb: null, battery_pct: 12, heaviest: null }, true)
  assert.equal(ar, "البطارية ضعيفة (12%)")
  assert.equal(noticeLine({ problems: [], free_disk_gb: null, battery_pct: null, heaviest: null }, false), "")
})

test("a hidden notice stays hidden until the problem clears", () => {
  assert.deepEqual(visibility(["disk"], []), { show: true, hidden: [] })
  assert.deepEqual(visibility(["disk"], ["disk"]), { show: false, hidden: ["disk"] })
  assert.deepEqual(visibility(["disk", "battery"], ["disk"]), { show: true, hidden: ["disk"] })
  assert.deepEqual(visibility([], ["disk"]), { show: false, hidden: [] })
  assert.deepEqual(visibility(["battery"], ["disk"]), { show: true, hidden: [] })
})
