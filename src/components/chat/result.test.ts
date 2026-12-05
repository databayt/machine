// node --test src/components/chat/result.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { CHAT_RESULT, emitChatResult, onChatResult, validResult, type ChatResult } from "./result.ts"
import { emptyTrace } from "./trace-pure.ts"

const ok: ChatResult = { session: null, source: "sales", title: "Quote ready", body: "Al-Ibda: 6,000 SAR" }

test("the event name is kun:chat-result", () => assert.equal(CHAT_RESULT, "kun:chat-result"))

test("validResult accepts a result, with or without a session and trace", () => {
  assert.equal(validResult(ok), true)
  assert.equal(validResult({ ...ok, session: "abc", trace: emptyTrace() }), true)
  assert.equal(validResult({ ...ok, title: "", body: "only a body" }), true)
})

test("validResult rejects the rest", () => {
  for (const bad of [null, undefined, 3, "x", {}, { ...ok, source: "" }, { ...ok, source: 1 }, { ...ok, session: 5 }, { ...ok, title: 1 },
    { ...ok, body: null }, { ...ok, title: " ", body: "" }, { ...ok, trace: null }, { ...ok, trace: "t" }]) assert.equal(validResult(bad), false, JSON.stringify(bad))
  const { session: _s, ...noSession } = ok
  assert.equal(validResult(noSession), false, "session must be present (null for the open one)")
})

test("emit and listen round-trip, unsubscribe stops it, bad payloads never reach the listener", () => {
  const g = globalThis as unknown as { window?: EventTarget }
  const had = g.window
  g.window = new EventTarget()
  try {
    const seen: ChatResult[] = []
    const off = onChatResult((r) => seen.push(r))
    assert.equal(emitChatResult(ok), true)
    assert.deepEqual(seen, [ok])
    g.window.dispatchEvent(new CustomEvent(CHAT_RESULT, { detail: { junk: true } }))
    assert.equal(seen.length, 1)
    assert.equal(emitChatResult({ ...ok, source: "" }), false)
    off()
    emitChatResult(ok)
    assert.equal(seen.length, 1)
  } finally {
    if (had === undefined) delete g.window
    else g.window = had
  }
})

test("without a window emit is a no-op and onChatResult gives a callable unsubscribe", () => {
  assert.equal(emitChatResult(ok), false)
  assert.doesNotThrow(onChatResult(() => {}))
})
