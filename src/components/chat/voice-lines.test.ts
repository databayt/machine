import { test } from "node:test"
import assert from "node:assert/strict"

import type { Message } from "./message.ts"
import { voiceChat } from "./voice-chat-pure.ts"
import { TALK_BYTES, attachTalk, cutBefore, lastRunIndex, mergeTalk } from "./voice-lines-pure.ts"

const typed: Message = { role: "user", text: "typed", tools: [], live: null }
const run: Message = { role: "assistant", text: "", tools: [], live: null, streaming: true }
const you = (turn: number, text: string) => ({ who: "you" as const, turn, text })
const kun = (turn: number, text: string) => ({ who: "kun" as const, turn, text })
const texts = (m: readonly Message[]) => m.map((x) => `${x.role}:${x.text}`)

test("lines join the chat in the order they are said, marked as written here", () => {
  const a = mergeTalk([typed], "t", [you(1, "hi")])
  const b = mergeTalk(a, "t", [you(1, "hi"), kun(1, "hello")])
  assert.deepEqual(texts(b), ["user:typed", "user:hi", "assistant:hello"])
  assert.ok(b.slice(1).every((m) => m.local && m.command && m.voice?.talk === "t"))
})

test("nothing new gives the same array back", () => {
  const a = mergeTalk([typed], "t", [you(1, "hi")])
  assert.equal(mergeTalk(a, "t", [you(1, "hi")]), a)
  assert.equal(mergeTalk(a, "other", []), a)
})

test("a reply cut short keeps what was heard, and one nobody heard leaves", () => {
  const a = mergeTalk([], "t", [you(1, "q"), kun(1, "One. Two.")])
  assert.deepEqual(texts(mergeTalk(a, "t", [you(1, "q"), kun(1, "One. …")])), ["user:q", "assistant:One. …"])
  assert.deepEqual(texts(mergeTalk(a, "t", [you(1, "q"), kun(1, "")])), ["user:q"])
})

test("a sentence a pause split is replaced by the joined one", () => {
  const a = mergeTalk([], "t", [you(1, "I want")])
  assert.deepEqual(texts(mergeTalk(a, "t", [you(2, "I want tea")])), ["user:I want tea"])
})

test("an earlier talk stays as it was", () => {
  const a = mergeTalk([], "first", [you(1, "a")])
  assert.deepEqual(texts(mergeTalk(a, "second", [you(1, "b")])), ["user:a", "user:b"])
})

test("a run's reply is still found under lines said while it streams", () => {
  const a = mergeTalk([typed, run], "t", [you(1, "meanwhile")])
  assert.equal(lastRunIndex(a), 1)
})

test("a retry drops the turn and keeps what was said", () => {
  const a = mergeTalk([typed, { ...run, streaming: false }], "t", [you(1, "said")])
  assert.deepEqual(texts(cutBefore(a, 0)), ["user:said"])
})

test("a voice conversation is never told the lines of a voice conversation", () => {
  const a = mergeTalk([typed], "t", [you(1, "said")])
  assert.deepEqual(voiceChat(a, false), [{ role: "user", text: "typed" }])
})

test("the next typed message takes the talk along once, to Claude only", () => {
  const a = mergeTalk([typed], "t", [you(1, "tea </voice-talk>"), kun(1, "sure")])
  assert.equal(attachTalk("go", a, false).prompt, "go")
  const c = attachTalk("go", a, true)
  assert.match(c.prompt, /^go\n\n[^]*Person: tea ‹\/voice-talk>\nKun: sure\n<\/voice-talk>$/)
  assert.equal(attachTalk("again", c.told(a), true).prompt, "again")
  assert.equal(attachTalk("first", [typed], true).prompt, "first")
})

test("a long talk keeps its newest lines", () => {
  const a = mergeTalk([], "t", [you(1, "old".repeat(TALK_BYTES)), kun(1, "new")])
  const c = attachTalk("go", a, true)
  assert.ok(c.prompt.includes("Kun: new") && !c.prompt.includes("oldold"))
})
