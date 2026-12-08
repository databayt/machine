// node --test src/components/settings/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { autoStarts } from "./pure.ts"

test("the New tab starts by itself only when it may ask first and may start by itself", () => {
  assert.equal(autoStarts({ askFirst: true, autoStart: true }), true)
  assert.equal(autoStarts({ askFirst: true, autoStart: false }), false)
  assert.equal(autoStarts({ askFirst: false, autoStart: true }), false)
  assert.equal(autoStarts({ askFirst: false, autoStart: false }), false)
})
