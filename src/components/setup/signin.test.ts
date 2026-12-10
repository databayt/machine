import assert from "node:assert/strict"
import { test } from "node:test"

import { resultText, signinSeat } from "./signin.ts"

test("finds the seat of a sign-in step only", () => {
  assert.equal(signinSeat("seat.chatgpt.signin"), "chatgpt")
  assert.equal(signinSeat("seat.chatgpt.plan"), null)
  assert.equal(signinSeat("seat..signin"), null)
  assert.equal(signinSeat("gh.signin"), null)
})

test("says signed in, or why a person must do it, in both languages", () => {
  assert.equal(resultText({ ok: true, reason: "signed-in" }, false), "Signed in")
  assert.equal(resultText({ ok: false, reason: "captcha" }, false), "Sign in by hand: the site asks for a CAPTCHA")
  assert.match(resultText({ ok: false, reason: "no-keychain" }, true), /سجّل يدويًا/)
  assert.match(resultText({ ok: false, reason: "never heard of it" }, false), /^Sign in by hand/)
})
