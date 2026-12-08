// node --test src/components/chat/target.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { logoOf, makerLogo } from "./logo-pure.ts"
import { KUN, askArgs, clearChatPick, mentionTarget, parseTarget, pickArg, readChatOverride, readPick, readTarget, setChatPick, setReadiness, targetName, targetRows, writePick, writeTarget } from "./target-pure.ts"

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

test("a pick for this chat sits on top of the saved choice; a saved write or a new chat drops it", () => {
  clearChatPick()
  setChatPick("agent:codex", { model: "gpt-5", label: "GPT-5" })
  assert.equal(readTarget(), "agent:codex")
  assert.equal(readPick("agent:codex")?.model, "gpt-5")
  assert.equal(readPick(KUN), null) // another target still reads its own (saved) pick
  // The effort joins the model already held for the chat.
  setChatPick("agent:codex", { effort: "high" })
  assert.deepEqual(readPick("agent:codex"), { model: "gpt-5", effort: "high", label: "GPT-5" })
  // The run is handed the chat's pick.
  assert.deepEqual(pickArg("agent:codex", readPick("agent:codex")), { driver: "codex", model: "gpt-5", effort: "high" })
  // Automatic for this chat: no model, even where one is saved.
  setChatPick(KUN, { model: null })
  assert.equal(readTarget(), KUN)
  assert.equal(readPick(KUN), null)
  clearChatPick()
  assert.equal(readChatOverride(), null)
  // A saved pick or target replaces it.
  setChatPick("agent:codex", { model: "gpt-5" })
  writePick(KUN, { model: "opus" })
  assert.equal(readChatOverride(), null)
  setChatPick("agent:codex", {})
  writeTarget(KUN)
  assert.equal(readChatOverride(), null)
  assert.equal(readTarget(), KUN)
})

test("a chat's own target that is not ready falls back to Kun like a saved one", () => {
  setChatPick("agent:codex", { model: "gpt-5" })
  setReadiness(new Set(["agent:claude"]))
  assert.equal(readTarget(), KUN)
  setReadiness(new Set(["agent:codex"]))
  assert.equal(readTarget(), "agent:codex")
  setReadiness(null)
  clearChatPick()
})

test("each target has the maker's mark; a gateway's model is marked by its maker", () => {
  assert.equal(logoOf(KUN), "/logos/claude-code.svg")
  assert.equal(logoOf("agent:claude"), "/logos/claude-code.svg")
  assert.equal(logoOf("agent:codex"), "/logos/openai.svg")
  assert.equal(logoOf("seat:chatgpt"), "/logos/openai.svg")
  assert.equal(logoOf("agent:hermes"), "/logos/hermes.png")
  assert.equal(logoOf("seat:grok"), "/logos/grok.png")
  assert.equal(logoOf("seat:unknownseat"), null)
  assert.equal(logoOf(KUN, "sonnet"), "/logos/claude.svg")
  assert.equal(logoOf("agent:opencode", "anthropic/claude-opus"), "/logos/claude.svg")
  assert.equal(logoOf("agent:opencode", "deepseek/deepseek-v3"), "/logos/deepseek.svg")
  assert.equal(logoOf("agent:opencode", "minimax/m2"), "/logos/minimax.svg")
  assert.equal(logoOf("agent:opencode", "nvidia/nemotron"), "/logos/nvidia.svg")
  assert.equal(logoOf("agent:opencode", "some/unknown-model"), "/logos/opencode.svg")
  assert.equal(logoOf("agent:codex", "gpt-5-codex"), "/logos/openai.svg") // a lane that is not a gateway keeps its own mark
  assert.equal(makerLogo("o3-mini"), "/logos/openai.svg")
  assert.equal(makerLogo(null), null)
})
