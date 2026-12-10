// node --test src/components/chat/seat-route.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { handoffIntent, planIntent, routeBySeat, seatForRole } from "./seat-route-pure.ts"
import { buildContext, chatThread, isSeatRow, lastAnswer, parseSeatRow, peekThread, resetThread, seatHref, seatLabel, seatRowId, setThread, turnsToMessages, validThread } from "./seat-thread-pure.ts"
import { KUN } from "./target-pure.ts"

const rows = (...seats: string[]) => [{ target: KUN, group: "kun" as const }, ...seats.map((s) => ({ target: `seat:${s}`, group: "seat" as const })), { target: "agent:codex", group: "agent" as const }]

test("brainstorm words, English and Arabic", () => {
  assert.equal(planIntent("let's discuss the pricing model"), "brainstorm")
  assert.equal(planIntent("Help me brainstorm names for the app"), "brainstorm")
  assert.equal(planIntent("think this through with me"), "brainstorm")
  assert.equal(planIntent("read the repo and tell me what you think"), "brainstorm")
  assert.equal(planIntent("ناقش معي خطة الإطلاق"), "brainstorm")
  assert.equal(planIntent("فكّر في طريقة أفضل"), "brainstorm")
  assert.equal(planIntent("خطة للأسبوع القادم"), "brainstorm")
})

test("research words", () => {
  assert.equal(planIntent("find sources on school fees in Sudan"), "research")
  assert.equal(planIntent("compare prices of hosting plans"), "research")
  assert.equal(planIntent("what is the latest on Tauri 2"), "research")
  assert.equal(planIntent("ابحث عن منصات إدارة المدارس"), "research")
})

test("second opinion words", () => {
  assert.equal(planIntent("poke holes in this plan"), "second")
  assert.equal(planIntent("I want a second opinion on the schema"), "second")
  assert.equal(planIntent("أريد رأي ثاني في هذا التصميم"), "second")
})

test("code, file and build orders stay null", () => {
  assert.equal(planIntent("fix the login bug"), null)
  assert.equal(planIntent("please deploy hogwarts"), null)
  assert.equal(planIntent("build the settings page and discuss nothing"), null)
  assert.equal(planIntent("discuss the change in src/app/page.tsx"), null)
  assert.equal(planIntent("plan around `useChatSend`"), null)
  assert.equal(planIntent("أصلح خطأ الدخول"), null)
  assert.equal(planIntent("انشر النسخة الجديدة"), null)
  assert.equal(planIntent("hello"), null)
  assert.equal(planIntent(""), null)
})

test("a verb inside a discussion is not an order", () => {
  assert.equal(planIntent("discuss how we should fix onboarding"), "brainstorm")
})

test("with Claude overrides every role", () => {
  assert.equal(planIntent("plan the launch with Claude"), null)
  assert.equal(planIntent("ناقش الخطة بكلود"), null)
  assert.equal(planIntent("ابحث مع كلود"), null)
})

test("role to seat: the first ready one, in order", () => {
  assert.equal(seatForRole("brainstorm", rows("chatgpt", "deepseek")), "seat:chatgpt")
  assert.equal(seatForRole("brainstorm", rows("deepseek")), "seat:deepseek")
  assert.equal(seatForRole("research", rows("chatgpt")), null)
  assert.equal(seatForRole("research", rows("chatgpt", "perplexity")), "seat:perplexity")
  assert.equal(seatForRole("second", rows("grok", "glm")), "seat:glm")
  assert.equal(seatForRole("second", rows()), null)
})

test("routeBySeat moves only a chat still on Kun", () => {
  assert.equal(routeBySeat("let's discuss this", KUN, rows("chatgpt")), "seat:chatgpt")
  assert.equal(routeBySeat("let's discuss this", "agent:codex", rows("chatgpt")), null)
  assert.equal(routeBySeat("let's discuss this", "seat:deepseek", rows("chatgpt")), null)
  assert.equal(routeBySeat("let's discuss this", KUN, rows()), null)
  assert.equal(routeBySeat("fix this", KUN, rows("chatgpt")), null)
})

test("hand-off words", () => {
  assert.equal(handoffIntent("write the prompt"), "write")
  assert.equal(handoffIntent("ok write me a prompt for Claude Code"), "write")
  assert.equal(handoffIntent("اكتب البرومبت"), "write")
  assert.equal(handoffIntent("اكتب لي برومبت"), "write")
  assert.equal(handoffIntent("build it"), "build")
  assert.equal(handoffIntent("ok, implement it"), "build")
  assert.equal(handoffIntent("نفّذ"), "build")
  assert.equal(handoffIntent("نفذها"), "build")
  assert.equal(handoffIntent("write the prompt, then build it"), "write")
  assert.equal(handoffIntent("what is a prompt"), null)
  assert.equal(handoffIntent("we should not build it that way"), "build")
  assert.equal(handoffIntent(""), null)
})

test("the thread id is one per chat, valid, and new after a reset", () => {
  resetThread()
  assert.equal(peekThread(), null)
  const a = chatThread()
  assert.ok(validThread(a))
  assert.equal(chatThread(), a)
  resetThread()
  assert.notEqual(chatThread(), a)
  setThread("abc_DEF-1")
  assert.equal(peekThread(), "abc_DEF-1")
  setThread("bad id!")
  assert.equal(peekThread(), null)
  assert.equal(validThread("a".repeat(81)), false)
})

test("saved turns become messages; the context leads with the last answer", () => {
  const turns = [
    { role: "user" as const, text: "plan it", at: 1 },
    { role: "assistant" as const, text: "  ", at: 2 },
    { role: "assistant" as const, text: "Step one", at: 3 },
    { role: "user" as const, text: "write the prompt", at: 4 },
    { role: "assistant" as const, text: "Do X then Y", at: 5 },
  ]
  const ms = turnsToMessages(turns)
  assert.deepEqual(ms.map((m) => m.role), ["user", "assistant", "user", "assistant"])
  assert.equal(lastAnswer(turns), "Do X then Y")
  assert.equal(lastAnswer([]), "")
  const ctx = buildContext(turns, "ChatGPT", "You: plan it")
  assert.ok(ctx.startsWith("Prompt (ChatGPT's last answer):\n\nDo X then Y"))
  assert.ok(ctx.includes("You: plan it"))
})

test("sessions row ids round-trip", () => {
  const r = { seat: "chatgpt", id: "t_1-a" }
  assert.equal(seatRowId(r), "seat:chatgpt:t_1-a")
  assert.equal(isSeatRow(seatRowId(r)), true)
  assert.equal(isSeatRow("abc"), false)
  assert.deepEqual(parseSeatRow("seat:chatgpt:t_1-a"), { seat: "chatgpt", thread: "t_1-a" })
  assert.equal(parseSeatRow("seat:chatgpt"), null)
  assert.equal(seatHref("ar", r), "/ar/?seat=chatgpt&thread=t_1-a")
  assert.equal(seatLabel("chatgpt"), "ChatGPT")
  assert.equal(seatLabel("zed"), "Zed")
})
