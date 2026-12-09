// node --test src/components/brainstorm/handoff.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { carryHref, handoffPrompt, MAX_CONTEXT_CHARS, MAX_TRANSCRIPT_CHARS, seedTargets, transcriptText } from "./handoff.ts"

const turns = [
  { role: "user", text: " What should we call it? " },
  { role: "assistant", text: "Kun Seats." },
  { role: "assistant", text: "   " },
]

test("a transcript names who spoke, oldest first, and drops empty turns", () => {
  assert.equal(transcriptText(turns, "ChatGPT"), "You: What should we call it?\n\nChatGPT: Kun Seats.")
  assert.equal(transcriptText([], "ChatGPT"), "")
})

test("a long transcript loses its oldest turns, whole", () => {
  const many = Array.from({ length: 40 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", text: `turn ${i} ${"x".repeat(60)}` }))
  const out = transcriptText(many, "GLM", 500)
  assert.ok(out.startsWith("[earlier turns trimmed]\n\n"))
  assert.ok(out.length <= 500 + 30)
  assert.ok(out.includes("turn 39") && !out.includes("turn 0 "))
  assert.ok(MAX_TRANSCRIPT_CHARS > 0)
})

test("each next step is a prompt that carries the transcript", () => {
  const t = transcriptText(turns, "Gemini")
  const idea = handoffPrompt("idea", "Gemini", t)
  assert.ok(idea.includes("idea skill") && idea.includes("GitHub issue") && idea.endsWith(`---\n${t}\n---`))
  const spec = handoffPrompt("spec", "Gemini", t, "databayt/kun#12")
  assert.ok(spec.includes("databayt/kun#12") && spec.includes("gh issue comment") && spec.includes(t))
  const chat = handoffPrompt("chat", "Gemini", t)
  assert.ok(chat.startsWith("Context from my brainstorm with Gemini") && chat.includes(t))
})

const lanes = [
  { id: "c", name: "Claude Code (primary)", installed: true, seed: true },
  { id: "x", name: "Codex", installed: true, seed: true },
  { id: "a", name: "Antigravity", installed: false, seed: true },
  { id: "h", name: "Hermes gateway", installed: true, seed: false },
  { id: "f", name: "Claude Code free (Nous)", installed: true, seed: true },
]

test("only installed agents that take an opening prompt are targets", () => {
  assert.deepEqual(
    seedTargets(lanes).map((x) => x.lane),
    ["c", "x", "f"],
  )
  assert.deepEqual(seedTargets(lanes)[1], { lane: "x", name: "Codex" })
})

test("a private chat is offered Claude Code only, never a free model", () => {
  assert.deepEqual(seedTargets(lanes, true), [{ lane: "c", name: "Claude Code" }])
  assert.deepEqual(seedTargets(lanes.filter((l) => l.id !== "c"), true), [])
})

test("the Terminal address carries the lane and the file path, encoded", () => {
  const href = carryHref("ar", "c", "/Users/a b/.kun/machine/handoff/20261130-101500-it's.md")
  const u = new URL(href, "http://x")
  assert.equal(u.pathname, "/ar/terminal/")
  assert.equal(u.searchParams.get("open"), "c")
  assert.equal(u.searchParams.get("context"), "/Users/a b/.kun/machine/handoff/20261130-101500-it's.md")
  assert.equal(u.searchParams.get("from"), null)
  assert.ok(MAX_CONTEXT_CHARS > MAX_TRANSCRIPT_CHARS)
})

test("the Terminal address names the chat it came from, when there is one", () => {
  const u = new URL(carryHref("en", "x", "/p/a.md", "sess 1"), "http://x")
  assert.equal(u.searchParams.get("from"), "sess 1")
  assert.equal(new URL(carryHref("en", "x", "/p/a.md", null), "http://x").searchParams.has("from"), false)
})

test("the Terminal address keeps the task the chat is about, when there is one", () => {
  const u = new URL(carryHref("en", "c", "/p/a.md", "s1", "databayt/machine#55"), "http://x")
  assert.equal(u.searchParams.get("task"), "databayt/machine#55")
  assert.equal(u.searchParams.get("from"), "s1")
  assert.equal(new URL(carryHref("en", "c", "/p/a.md", "s1"), "http://x").searchParams.has("task"), false)
})
