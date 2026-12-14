// node --test src/components/chat/voice-chat.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { fromCrm, fromPath, withReferences } from "./attach.ts"
import type { Message } from "./message.ts"
import { voiceChat } from "./voice-chat-pure.ts"

const m = (role: "user" | "assistant", text: string, over: Partial<Message> = {}): Message => ({ role, text, tools: [], live: null, ...over })

test("a private chat gives null, whatever the messages are", () => {
  assert.equal(voiceChat([m("user", "hello")], true), null)
  assert.equal(voiceChat([], true), null)
})

test("a message that carries a CRM record makes the chat private, whatever the flag says", () => {
  const crm = fromCrm({ id: "r1", name: "A Person" }, "hogwarts", "leads")
  const withRecord = withReferences("call them back", [crm])
  assert.equal(voiceChat([m("user", "hello"), m("user", withRecord), m("assistant", "done")], false), null)
  // A file reference is not a CRM record: that chat may go.
  assert.equal(voiceChat([m("user", withReferences("read this", [fromPath("/a/b.md")]))], false)!.length, 1)
})

test("an empty chat gives an empty list", () => {
  assert.deepEqual(voiceChat([], false), [])
})

test("a streaming, failed or blank message is left out", () => {
  const out = voiceChat([m("user", "a"), m("assistant", "half", { streaming: true }), m("assistant", "x", { error: "boom" }), m("user", "   \n"), m("assistant", "b")], false)
  assert.deepEqual(out, [{ role: "user", text: "a" }, { role: "assistant", text: "b" }])
})

test("only role and text leave, the text trimmed", () => {
  const out = voiceChat([m("user", "  hi  ", { route: "r", private: true, dirs: ["/x"] } as Partial<Message>)], false)
  assert.deepEqual(out, [{ role: "user", text: "hi" }])
  assert.deepEqual(Object.keys(out![0]!).sort(), ["role", "text"])
})

test("a long message is cut to 2000 characters", () => {
  assert.equal(voiceChat([m("user", "x".repeat(5000))], false)![0]!.text.length, 2000)
})

test("only the last 12 are kept, oldest first", () => {
  const all = Array.from({ length: 20 }, (_, i) => m(i % 2 ? "assistant" : "user", `msg ${i}`))
  const out = voiceChat(all, false)!
  assert.equal(out.length, 12)
  assert.equal(out[0]!.text, "msg 8")
  assert.equal(out[11]!.text, "msg 19")
})
