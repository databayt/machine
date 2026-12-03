import assert from "node:assert/strict"
import { test } from "node:test"

import { cliHref, terminalOnly } from "./cli-pure.ts"

test("a terminal session opens the chat on its id, titled by its first prompt", () => {
  assert.equal(cliHref("ar", { id: "abc-1", title: "fix login" }), "/ar/?s=abc-1&title=fix%20login")
  assert.equal(cliHref("en", { id: "abc-1", title: "" }), "/en/?s=abc-1")
})

test("a session the app already lists is not repeated in the terminal group", () => {
  const cli = [{ id: "a" }, { id: "b" }, { id: "c" }]
  assert.deepEqual(terminalOnly(cli, [{ id: "b" }]), [{ id: "a" }, { id: "c" }])
  assert.deepEqual(terminalOnly(cli, []), cli)
})
