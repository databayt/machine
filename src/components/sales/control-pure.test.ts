import assert from "node:assert/strict"
import { test } from "node:test"

import type { LoopDoc } from "../docs/loop-switches-pure.ts"
import { controlOf, dailyCapOf, jobKeyOf, jobVerbs, loopOf, networkOn, parseCap, refusalOf, startsSending } from "./control-pure.ts"

const doc = (on: boolean, cap: number | string): LoopDoc => ({ loop: "outreach", version: 3, updatedAt: "", updatedBy: "", config: { brands: { hogwarts: { networks: { email: { on } } } }, models: {}, numbers: { dailyCap: cap } } })

test("the network and the daily limit are read from the config; missing is null", () => {
  assert.equal(networkOn(doc(true, 3), "hogwarts", "email"), true)
  assert.equal(networkOn(doc(true, 3), "hogwarts", "whatsapp"), null)
  assert.equal(networkOn(null, "hogwarts", "email"), null)
  assert.equal(dailyCapOf(doc(true, 3)), 3)
  assert.equal(dailyCapOf(doc(true, "x")), null)
})
test("a daily limit is a whole number from 0 to 10", () => {
  assert.equal(parseCap("0"), 0)
  assert.equal(parseCap(" 10 "), 10)
  assert.equal(parseCap("11"), null)
  assert.equal(parseCap("-1"), null)
  assert.equal(parseCap("2.5"), null)
  assert.equal(parseCap(""), null)
})
test("only starting or raising asks a yes", () => {
  assert.equal(startsSending(false, true), true)
  assert.equal(startsSending(true, false), false)
  assert.equal(startsSending(null, true), true)
  assert.equal(startsSending(3, 5), true)
  assert.equal(startsSending(3, 2), false)
  assert.equal(startsSending(3, 3), false)
})
test("a refusal is told apart", () => {
  assert.equal(refusalOf({ status: 403, message: "x", body: { error: "whatsapp_closed" } }), "whatsapp_closed")
  assert.equal(refusalOf({ status: 403, message: "x", body: {} }), "forbidden")
  assert.equal(refusalOf({ status: 409, message: "x", body: {} }), "changed")
  assert.equal(refusalOf({ status: 400, message: "x", body: {} }), "cap")
  assert.equal(refusalOf(new Error("boom")), "other")
  assert.equal(refusalOf("whatsapp_closed"), "whatsapp_closed")
})
test("a job offers run, and pause or resume by its state", () => {
  assert.deepEqual(jobVerbs({ paused: false, actions: ["run", "pause"] }), { run: true, loop: "pause" })
  assert.deepEqual(jobVerbs({ paused: true, actions: ["resume"] }), { run: false, loop: "resume" })
  assert.deepEqual(jobVerbs({ paused: false, actions: [] }), { run: false, loop: null })
})
test("a control is a loop of a brand's network or a job by its key; anything else switches nothing", () => {
  const loop = { kind: "loop", brand: "hogwarts", network: "email", key: null }
  const job = { kind: "job", brand: null, network: null, key: "sales-funding" }
  assert.deepEqual(loopOf(loop), { brand: "hogwarts", network: "email" })
  assert.equal(loopOf(job), null)
  assert.equal(jobKeyOf(job), "sales-funding")
  assert.equal(jobKeyOf(loop), null)
  assert.equal(jobKeyOf({ kind: "other", brand: null, network: null, key: null }), null)
  assert.equal(controlOf({}), null)
  assert.equal(controlOf({ control: null }), null)
  assert.deepEqual(controlOf({ control: job }), job)
})
