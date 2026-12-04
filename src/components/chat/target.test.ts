// node --test src/components/chat/target.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { KUN, askArgs, mentionTarget, parseTarget, targetName, targetRows } from "./target-pure.ts"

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

test("a message that starts by addressing one agent or seat moves the target", () => {
  const rows = targetRows(new Set(["claude", "codex", "opencode", "agy"]), [{ id: "chatgpt", name: "ChatGPT" }, { id: "gemini", name: "Gemini" }], "Kun")
  assert.equal(mentionTarget("Ask Codex to investigate the Windows build", rows), "agent:codex")
  assert.equal(mentionTarget("have the opencode agent review this", rows), "agent:opencode")
  assert.equal(mentionTarget("tell Claude Code: fix the build", rows), "agent:claude")
  assert.equal(mentionTarget("let the antigravity agent check it", rows), "agent:agy")
  assert.equal(mentionTarget("get gemini cli to run it", rows), "agent:agy")
  assert.equal(mentionTarget("ask gemini to summarise", rows), "seat:gemini")
  assert.equal(mentionTarget("ask the ChatGPT, what is a monad", rows), "seat:chatgpt")
  assert.equal(mentionTarget("اطلب من codex يراجع البناء", rows), "agent:codex")
  assert.equal(mentionTarget("خلّي opencode يفحص الأخطاء", rows), "agent:opencode")
  assert.equal(mentionTarget("اجعل chatgpt يلخص هذا", rows), "seat:chatgpt")
})

test("a mention that is not at the start, not addressed, or not installed is nothing", () => {
  const rows = targetRows(new Set(["codex"]), [{ id: "chatgpt", name: "ChatGPT" }], "Kun")
  assert.equal(mentionTarget("Please fix this, then ask Codex to review", rows), null)
  assert.equal(mentionTarget("What does Codex do?", rows), null)
  assert.equal(mentionTarget("ask Hermes to deploy", rows), null)
  assert.equal(mentionTarget("ask Kun to plan it", rows), null)
  assert.equal(mentionTarget("ask codexx to run", rows), null)
  assert.equal(mentionTarget("", rows), null)
})
