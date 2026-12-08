// node --test src/components/chat/ready.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { statusReply } from "./command-pure.ts"
import {
  blockInfo,
  effectiveTarget,
  hiddenRows,
  namedUnready,
  readySet,
  fallbackNote,
  imageBlockedLine,
  imageOffered,
  imageSeat,
  isBlocked,
  notReadyLines,
  PENDING,
  plainFailure,
  readyRows,
  readyTargetRows,
  targetLabel,
  type ReadyState,
} from "./ready-pure.ts"
import { KUN, readTarget, setReadiness, targetRows, writeTarget } from "./target-pure.ts"

const seats = [{ id: "chatgpt", name: "ChatGPT" }, { id: "deepseek", name: "DeepSeek" }]
const installed = new Set(["claude", "codex"])
const ok = (...list: { target: string; ready: boolean; reason?: ReadyState extends never ? never : "login" | "limit" | "restricted" | "missing" | "unknown" | null; until?: string | null }[]): ReadyState => ({
  kind: "ok",
  list: list.map((l) => ({ target: l.target, ready: l.ready, reason: l.reason ?? null, until: l.until ?? null })),
})
const names = (s: ReadyState) => readyTargetRows(installed, seats, "Kun", s).map((r) => r.target)

const allRows = targetRows(installed, seats, "Kun")

test("with a real answer a target with no row is not ready, except Kun; a ready row stays", () => {
  const s = ok({ target: "agent:claude", ready: true }, { target: "agent:codex", ready: true }, { target: "seat:chatgpt", ready: false, reason: "login" })
  // deepseek has no row: hidden, like the one that answered not ready
  assert.deepEqual(names(s), [KUN, "agent:claude", "agent:codex"])
  assert.deepEqual(names(ok()), [KUN])
  assert.equal(blockInfo(s, "seat:deepseek")?.reason, "unknown")
  assert.equal(blockInfo(s, "seat:chatgpt")?.reason, "login")
  assert.equal(blockInfo(s, KUN), null)
  assert.equal(blockInfo(s, "agent:codex"), null)
  assert.equal(names(ok({ target: KUN, ready: false, reason: "unknown" })).includes(KUN), true)
  assert.deepEqual(hiddenRows(allRows, s).map((r) => r.target), ["seat:chatgpt", "seat:deepseek"])
  assert.deepEqual(hiddenRows(allRows, PENDING), [])
  assert.deepEqual([...readySet(s)!].sort(), ["agent:claude", "agent:codex"])
})

test("until the first answer only Kun is shown; only an older app (no command) keeps today's lists", () => {
  assert.deepEqual(names(PENDING), [KUN])
  assert.deepEqual(names({ kind: "missing" }), [KUN, "agent:claude", "agent:codex", "seat:chatgpt", "seat:deepseek"])
  assert.equal(readySet({ kind: "missing" }), null)
  assert.equal(readySet(PENDING), null)
  assert.deepEqual(hiddenRows(allRows, { kind: "missing" }), [])
  assert.equal(isBlocked({ kind: "missing" }, "seat:chatgpt"), false)
  assert.equal(isBlocked(PENDING, "seat:chatgpt"), false)
})

test("naming a target that exists but is hidden gives the reason and what to do", () => {
  const s = ok({ target: "agent:claude", ready: true }, { target: "seat:chatgpt", ready: false, reason: "login" }, { target: "agent:codex", ready: false, reason: "limit", until: "5 pm" })
  const hidden = hiddenRows(allRows, s)
  assert.equal(namedUnready("ask", "chatgpt summarize this", hidden, s, false), "ChatGPT needs a sign-in: open Brainstorm and sign in once.")
  assert.equal(namedUnready("agent", "codex", hidden, s, false), "Codex has reached its limit: wait for it to lift.")
  assert.equal(namedUnready("model", "chatgpt gpt-5", hidden, s, true), "ChatGPT يحتاج إلى تسجيل الدخول: افتح صفحة العصف الذهني وسجّل الدخول مرة واحدة.")
  assert.equal(namedUnready("mention", "ask ChatGPT to review this", hidden, s, false), "ChatGPT needs a sign-in: open Brainstorm and sign in once.")
  assert.equal(namedUnready("ask", "nobody do x", hidden, s, false), null)
  assert.equal(namedUnready("ask", "chatgpt x", [], s, false), null)
})

test("a saved target that is not ready is replaced by Kun with one line, and comes back when it is ready", () => {
  const bad = ok({ target: "seat:chatgpt", ready: false, reason: "login" })
  assert.equal(isBlocked(bad, "seat:chatgpt"), true)
  assert.equal(effectiveTarget("seat:chatgpt", bad), KUN)
  assert.equal(effectiveTarget("seat:chatgpt", ok({ target: "seat:chatgpt", ready: true })), "seat:chatgpt")
  assert.equal(effectiveTarget("agent:claude", bad), KUN) // no row in a real answer: not ready
  assert.equal(effectiveTarget("agent:claude", { kind: "missing" }), "agent:claude")
  assert.equal(effectiveTarget("seat:chatgpt", PENDING), "seat:chatgpt") // not known: not blocked
  assert.equal(fallbackNote("seat:chatgpt", bad, "ChatGPT", false), "ChatGPT needs a sign-in, so this chat uses Kun")
  assert.equal(fallbackNote("seat:chatgpt", bad, "ChatGPT", true), "ChatGPT يحتاج إلى تسجيل الدخول، لذا تستخدم هذه المحادثة كُن")
  assert.equal(fallbackNote("agent:codex", ok({ target: "agent:codex", ready: false, reason: "limit", until: "5 pm" }), "Codex", false), "Codex has reached its limit until 5 pm, so this chat uses Kun")
  assert.equal(fallbackNote(KUN, bad, "Kun", false), null)
  assert.equal(fallbackNote("seat:deepseek", bad, "DeepSeek", false), "DeepSeek is not ready, so this chat uses Kun") // no row: not ready
  assert.equal(fallbackNote("seat:chatgpt", { kind: "missing" }, "ChatGPT", false), null)
  // the store the app reads: readTarget() follows it, the saved choice is untouched
  const mem = new Map<string, string>()
  Object.assign(globalThis, { localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) } })
  writeTarget("seat:chatgpt")
  assert.equal(readTarget(), "seat:chatgpt")
  setReadiness(new Set(["agent:codex"]))
  assert.equal(readTarget(), KUN)
  assert.equal(mem.get("kun.chat.target"), "seat:chatgpt")
  setReadiness(new Set(["seat:chatgpt"]))
  assert.equal(readTarget(), "seat:chatgpt")
  setReadiness(null)
  assert.equal(readTarget(), "seat:chatgpt")
})

test("/image: a ready seat by default, a named seat that is not ready gives the reason, none ready is offered nowhere", () => {
  const SEATS = ["gemini", "chatgpt"]
  const chatgptDown = ok({ target: "image:chatgpt", ready: false, reason: "login" })
  assert.deepEqual(imageSeat(null, ok({ target: "image:gemini", ready: true }), SEATS), { seat: "gemini", blocked: null })
  assert.deepEqual(imageSeat(null, ok({ target: "image:chatgpt", ready: true }), SEATS), { seat: "chatgpt", blocked: null }) // gemini has no row
  assert.deepEqual(imageSeat(null, ok({ target: "image:gemini", ready: false, reason: "restricted" }, { target: "image:chatgpt", ready: true }), SEATS), { seat: "chatgpt", blocked: null })
  assert.deepEqual(imageSeat("chatgpt", chatgptDown, SEATS), { seat: null, blocked: { seat: "chatgpt", reason: "login" } })
  assert.deepEqual(imageSeat("gemini", ok({ target: "image:gemini", ready: true }, { target: "image:chatgpt", ready: false, reason: "login" }), SEATS), { seat: "gemini", blocked: null })
  const none = ok({ target: "image:gemini", ready: false, reason: "limit" }, { target: "image:chatgpt", ready: false, reason: "login" })
  assert.equal(imageSeat(null, none, SEATS).seat, null)
  assert.equal(imageOffered(none, SEATS), false)
  assert.equal(imageOffered(ok({ target: "image:gemini", ready: true }), SEATS), true)
  assert.equal(imageOffered(PENDING, SEATS), false)
  assert.equal(imageOffered({ kind: "missing" }, SEATS), true)
  assert.equal(imageBlockedLine("chatgpt", "login", false), "ChatGPT needs a sign-in: sign in on its site in the Chrome Kun uses.")
  assert.equal(imageBlockedLine("chatgpt", "login", true), "ChatGPT يحتاج إلى تسجيل الدخول: سجّل الدخول في موقعه من متصفح Chrome الذي يستخدمه كُن.")
})

test("/status lists what is not ready, with the reason and what to do; all ready adds nothing", () => {
  const s = ok({ target: "seat:chatgpt", ready: false, reason: "login" }, { target: "agent:codex", ready: false, reason: "limit", until: "5 pm" })
  const lines = notReadyLines(s, targetLabel, false)
  assert.deepEqual(lines, ["⁦ChatGPT⁩: needs a sign-in — open Brainstorm and sign in once", "⁦Codex⁩: has reached its limit until 5 pm — wait for it to lift"])
  assert.deepEqual(notReadyLines(ok({ target: "seat:chatgpt", ready: true }), targetLabel, false), [])
  assert.equal(notReadyLines(s, targetLabel, true)[0], "⁦ChatGPT⁩: يحتاج إلى تسجيل الدخول — افتح صفحة العصف الذهني وسجّل الدخول مرة واحدة")
  const env = { isAr: false, current: KUN, pick: null, rows: [], installed: null, seats: null, tools: null, run: null, lanes: [] }
  const reply = statusReply({ ...env, notReady: lines })
  assert.ok(reply.includes("- Not ready:\n  - ⁦ChatGPT⁩: needs a sign-in"))
  assert.ok(!statusReply(env).includes("Not ready"))
  assert.ok(statusReply({ ...env, isAr: true, notReady: lines }).includes("غير جاهز"))
})

test("a sign-in, limit or restriction failure reads as plain words, and names which kind it was", () => {
  assert.deepEqual(plainFailure("login: ChatGPT needs you to sign in", false), { kind: "login", text: "ChatGPT needs you to sign in" })
  assert.deepEqual(plainFailure("limit: ChatGPT is at its limit until 5 pm", false), { kind: "limit", text: "ChatGPT is at its limit until 5 pm" })
  assert.equal(plainFailure("restricted: ", false).text, "This account is restricted.")
  assert.deepEqual(plainFailure("login: ChatGPT needs you to sign in", true), { kind: "login", text: "يحتاج هذا الوكيل إلى تسجيل الدخول." })
  assert.deepEqual(plainFailure("timeout after 120 s", false), { kind: null, text: "timeout after 120 s" })
  assert.deepEqual(plainFailure("the login: page failed", false).kind, null)
  // a refusal in a private chat: its own clear line, with or without the prefix
  assert.equal(plainFailure("private: driver codex refused", false).kind, "private")
  assert.ok(plainFailure("private: x", false).text.startsWith("This chat is private"))
  assert.equal(plainFailure("run refused: private work cannot go to a free route", false, true).kind, "private")
  assert.equal(plainFailure("run refused: private work cannot go to a free route", false, false).kind, null)
  assert.ok(plainFailure("private: x", true).text.includes("خاصة"))
  assert.equal(targetLabel("seat:chatgpt"), "ChatGPT")
  assert.equal(targetLabel("agent:codex"), "Codex")
})
