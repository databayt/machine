import assert from "node:assert/strict"
import { test } from "node:test"
import { blockedCopy, blockedTitle, claudeStep, fixLabel, once, runsItself } from "./blocked-pure.ts"

test("a held message is sent exactly once, whoever finishes first", () => {
  let sent = 0
  const send = once(() => void sent++)
  assert.deepEqual([send(), send(), send()], [true, false, false])
  assert.equal(sent, 1)
})

test("the install step is found on a Mac and on Windows", () => {
  assert.equal(claudeStep(["gh.cli", "claude.cli"]), "claude.cli")
  assert.equal(claudeStep(["win.claude.cli"]), "win.claude.cli")
  assert.equal(claudeStep(["claude.login"]), null)
})

test("only a fix Kun can check promises to run by itself", () => {
  assert.ok(runsItself(["login", "free"]))
  assert.ok(!runsItself(["billing", "login"]))
  assert.ok(!runsItself(["claude"]))
})

test("every line has both languages", () => {
  for (const c of [...Object.values(blockedCopy), ...Object.values(blockedTitle), ...Object.values(fixLabel)]) assert.ok(c.en && c.ar)
})
