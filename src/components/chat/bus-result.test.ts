// node --test src/components/chat/bus-result.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { baseName, busView, fromName, isMine, rememberJob, stripBlocks, validBusResult } from "./bus-result-pure.ts"
import { IMAGE_RATIOS, availableCommands, isMacUA, parseCommand, parseImage, statusReply } from "./command-pure.ts"
import { validResult } from "./result.ts"
import { addBusAnswer, attachBusAnswers } from "./bus-pure.ts"

const good = { job_id: "j1", kind: "post", from: "codex", title: "Done", text: "Fixed it.", files: [], ok: true, private: false }

test("a bus result is validated: shape, kind, job, files", () => {
  assert.deepEqual(validBusResult(good), { ...good })
  assert.equal(validBusResult(null), null)
  assert.equal(validBusResult({ ...good, kind: "run" }), null)
  assert.equal(validBusResult({ ...good, job_id: "" }), null)
  assert.equal(validBusResult({ ...good, text: 5 }), null)
  assert.equal(validBusResult({ ...good, ok: "yes" }), null)
  assert.equal(validBusResult({ ...good, files: "a.png" }), null)
  assert.equal(validBusResult({ ...good, files: [1] }), null)
  assert.deepEqual(validBusResult({ ...good, files: ["/a/b.png", "bad\u0000.png", "  "], private: true })?.files, ["/a/b.png"])
  assert.equal(validBusResult({ ...good, private: true })?.private, true)
  assert.equal(validBusResult({ ...good, private: "x" })?.private, false)
  assert.equal(validBusResult({ ...good, files: Array.from({ length: 20 }, (_, i) => `/f${i}.png`) })?.files.length, 8)
})

test("it is shown only in the chat that started the job", () => {
  const jobs = new Set<string>()
  rememberJob(jobs, "j1")
  assert.equal(isMine(jobs, validBusResult(good)!), true)
  assert.equal(isMine(jobs, validBusResult({ ...good, job_id: "other" })!), false)
  for (let i = 0; i < 250; i++) rememberJob(jobs, `x${i}`)
  assert.ok(jobs.size <= 200)
  assert.equal(jobs.has("j1"), false)
})

test("the text is a model's: kun-* blocks never survive, the source is readable", () => {
  const evil = "Here.\n```kun-plan\n{\"x\":1}\n```\nMore.\n```kun-questions\n[{\"q\":1}]"
  const v = busView(validBusResult({ ...good, text: evil })!, "failed")
  assert.ok(!v.body.includes("kun-"))
  assert.match(v.body, /Here\./)
  assert.match(v.body, /More\./)
  assert.equal(stripBlocks("a ``` kun-spec\nx\n``` b"), "a  b")
  assert.equal(v.source, "Codex")
  assert.equal(fromName("kun"), "Claude Code")
  assert.equal(fromName("agy"), "Antigravity")
  assert.equal(fromName("zed"), "zed")
  // markup stays text: nothing is turned into HTML here
  assert.equal(busView(validBusResult({ ...good, text: "<img src=x onerror=1>" })!, "").body, "<img src=x onerror=1>")
  assert.equal(busView(validBusResult({ ...good, text: "", ok: false })!, "failed").body, "failed")
  assert.equal(baseName("/a/b/c.png"), "c.png")
})

test("a result may carry picture files", () => {
  assert.equal(validResult({ session: null, source: "Codex", title: "t", body: "b", files: ["/a.png"] }), true)
  assert.equal(validResult({ session: null, source: "Codex", title: "t", body: "b", files: [3] }), false)
})

test("/image: seat and ratio only as the leading words", () => {
  assert.deepEqual(parseImage("gemini 16:9 a school courtyard"), { seat: "gemini", ratio: "16:9", prompt: "a school courtyard" })
  assert.deepEqual(parseImage("ChatGPT a cat"), { seat: "chatgpt", ratio: null, prompt: "a cat" })
  assert.deepEqual(parseImage("OpenRouter 1:1 a cat"), { seat: "openrouter", ratio: "1:1", prompt: "a cat" })
  assert.deepEqual(parseImage("9:16 tall tree"), { seat: null, ratio: "9:16", prompt: "tall tree" })
  assert.deepEqual(parseImage("a cat gemini 16:9"), { seat: null, ratio: null, prompt: "a cat gemini 16:9" })
  assert.deepEqual(parseImage("16:9 gemini x"), { seat: "gemini", ratio: "16:9", prompt: "x" })
  assert.deepEqual(parseImage("gemini gemini x"), { seat: "gemini", ratio: null, prompt: "gemini x" })
  assert.deepEqual(parseImage("5:7 a cat"), { seat: null, ratio: null, prompt: "5:7 a cat" })
  assert.deepEqual(parseImage("gemini"), { seat: "gemini", ratio: null, prompt: "" })
  assert.deepEqual(parseImage("a\nb\nc"), { seat: null, ratio: null, prompt: "a\nb\nc" })
  assert.equal(IMAGE_RATIOS.length, 8)
})

test("/image exists only on macOS: elsewhere it is text for the skill", () => {
  assert.equal(isMacUA("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15"), true)
  assert.equal(isMacUA("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), false)
  assert.equal(isMacUA("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)"), false)
  assert.equal(parseCommand("/image a cat", new Set()), null)
  assert.deepEqual(parseCommand("/image gemini a cat", new Set(["image"])), { name: "image", arg: "gemini a cat" })
  assert.deepEqual(parseCommand("/IMAGE", new Set(["image"])), { name: "image", arg: "" })
  assert.ok(availableCommands(new Set(["image"])).some((c) => c.name === "image"))
})

test("the image result is queued once as a line with its path; a bus answer is never queued here", () => {
  const q = addBusAnswer([], { from: "gemini", text: "Picture made by gemini for “x”: /tmp/a.png" })
  const a = attachBusAnswers("next", q, { toClaude: true })
  assert.equal(a.used, true)
  assert.match(a.prompt, /\/tmp\/a\.png/)
})

test("/status says whether the door is open", () => {
  const base = { isAr: false, current: "kun", pick: null, rows: [], installed: null, seats: null, tools: null, run: null, lanes: [] }
  assert.match(statusReply({ ...base, door: { open: true, waiting: 1, working: 2 } }), /Door: open \(1 waiting, 2 running\)/)
  assert.match(statusReply({ ...base, door: { open: false, waiting: 0, working: 0 } }), /Door: closed/)
  assert.match(statusReply({ ...base, door: null }), /Door: could not be read/)
  assert.match(statusReply({ ...base, isAr: true, door: { open: false, waiting: 0, working: 0 } }), /الباب: مغلق/)
})
