// node --test src/components/notifications/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { buildFeed } from "./pure.ts"

const msg = (id: string, at: string, read = false) => ({
  id,
  from: "abdout",
  to: "ali",
  kind: "note" as const,
  body: { text: "hi " + id },
  createdAt: at,
  readAt: read ? at : null,
})

test("needs-you items lead, then messages and jobs newest first", () => {
  const feed = buildFeed({
    isAr: false,
    messages: [msg("a", "2026-11-01T10:00:00Z"), msg("b", "2026-11-02T10:00:00Z", true)],
    gate: { level: "red", pass: false, failing: ["gh.auth"], coreFailing: ["gh.auth"], extraFailing: [] } as never,
    health: { items: [{ key: "disk", ok: false, healed: false, detail: "low" }] } as never,
    trouble: { version: "0.2.0", why: "failed" },
    jobs: [{ id: "j1", kind: "render", status: "done", finishedAt: "2026-11-03T10:00:00Z" }],
  })
  assert.deepEqual(feed.map((n) => n.id), ["setup", "health:disk", "update:0.2.0", "job:j1", "message:b", "message:a"])
  assert.equal(feed[0].tone, "bad")
  assert.equal(feed.find((n) => n.id === "message:a")?.unread, true)
  assert.equal(feed.find((n) => n.id === "message:b")?.unread, false)
})

test("a green machine with no messages is an empty feed", () => {
  const feed = buildFeed({ isAr: true, messages: [], gate: { level: "green", failing: [] } as never, health: { items: [] } as never, trouble: null, jobs: [{ id: "j", kind: "x", status: "running", finishedAt: null }] })
  assert.equal(feed.length, 0)
})
