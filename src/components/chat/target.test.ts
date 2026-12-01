// node --test src/components/chat/target.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { KUN, askArgs, parseTarget, targetName, targetRows } from "./target-pure.ts"

test("Kun sends nothing extra", () => {
  assert.deepEqual(askArgs(KUN), {})
  assert.deepEqual(askArgs(null), {})
  assert.deepEqual(askArgs("agent:nope"), {})
  assert.deepEqual(askArgs("seat:Bad Id"), {})
})

test("an agent is a driver; a seat is the web driver plus its id", () => {
  assert.deepEqual(askArgs("agent:codex"), { driver: "codex" })
  assert.deepEqual(askArgs("seat:chatgpt"), { driver: "web", seat: "chatgpt" })
})

test("stored values are validated", () => {
  assert.equal(parseTarget("agent:claude"), "agent:claude")
  assert.equal(parseTarget("seat:gemini"), "seat:gemini")
  assert.equal(parseTarget("agent:free"), KUN)
  assert.equal(parseTarget("junk"), KUN)
  assert.equal(parseTarget(null), KUN)
})

test("rows: Kun first, only installed agents, then seats", () => {
  const rows = targetRows(new Set(["claude", "hermes"]), [{ id: "chatgpt", name: "ChatGPT" }, { id: "BAD", name: "x" }], "Kun")
  assert.deepEqual(rows.map((r) => r.target), ["kun", "agent:claude", "agent:hermes", "seat:chatgpt"])
  assert.equal(targetRows(null, [], "Kun").length, 6)
  assert.equal(targetName("seat:chatgpt", rows, "Kun"), "ChatGPT")
  assert.equal(targetName("agent:codex", rows, "Kun"), "Codex")
})
