// node --test src/components/chat/context-vector.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { ctxKey, fetchKey, makeCtx } from "./context-vector.ts"

test("fetchKey is department and repo only", () => {
  const a = makeCtx({ dept: "tech", repo: "kun" })
  assert.equal(fetchKey(a), "tech|kun")
  assert.equal(fetchKey(makeCtx({ dept: "tech", repo: "kun", sub: "web", block: "x", model: "opus" })), "tech|kun")
  assert.notEqual(fetchKey(a), fetchKey(makeCtx({ dept: "tech", repo: "mkan" })))
  assert.notEqual(fetchKey(a), fetchKey(makeCtx({ dept: "video", repo: "kun" })))
})

test("ctxKey changes with every part of the vector", () => {
  const base = makeCtx({ dept: "tech", repo: "kun" })
  const k = ctxKey(base)
  const variants = [
    makeCtx({ dept: "video", repo: "kun" }),
    makeCtx({ dept: "tech", repo: "mkan" }),
    makeCtx({ dept: "tech", repo: "kun", sub: "web" }),
    makeCtx({ dept: "tech", repo: "kun", block: "mail" }),
    makeCtx({ dept: "tech", repo: "kun", issue: "databayt/kun#1" }),
    makeCtx({ dept: "tech", repo: "kun", target: { kind: "driver", id: "codex" } }),
    makeCtx({ dept: "tech", repo: "kun", target: { kind: "seat", id: "kun" } }),
    makeCtx({ dept: "tech", repo: "kun", model: "opus" }),
    makeCtx({ dept: "tech", repo: "kun", effort: "high" }),
    makeCtx({ dept: "tech", repo: "kun", gearPicks: { a: "1" } }),
    makeCtx({ dept: "tech", repo: "kun", health: "red" }),
    makeCtx({ dept: "tech", repo: "kun", lang: "ar" }),
    makeCtx({ dept: "tech", repo: "kun", typed: ["mail"] }),
  ]
  const keys = new Set([k, ...variants.map(ctxKey)])
  assert.equal(keys.size, variants.length + 1)
})

test("ctxKey ignores the order of gear picks and typed terms, and their case", () => {
  const a = makeCtx({ gearPicks: { x: "1", y: "2" }, typed: ["Mail", "kun"] })
  const b = makeCtx({ gearPicks: { y: "2", x: "1" }, typed: ["kun", "mail", "MAIL"] })
  assert.equal(ctxKey(a), ctxKey(b))
})

test("makeCtx does not share state with its input", () => {
  const picks = { a: "1" }
  const c = makeCtx({ gearPicks: picks })
  picks.a = "2"
  assert.equal(c.gearPicks.a, "1")
})
