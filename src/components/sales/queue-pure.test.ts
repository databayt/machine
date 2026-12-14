// node --test src/components/sales/queue-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { emptyConfig, type LoopDoc } from "../docs/loop-switches-pure.ts"
import { DEFAULT_BRAND, brandLoop, canSendNow, funnelVersion, laneBody, nextSends, programsOf, previewOf, queueBrandOf, sinceDigest, stockCount } from "./queue-pure.ts"
import type { LineState, Wave } from "./types.ts"

const row = (companyId: string, sent = false, market = "sd") => ({ companyId, lane: "", segment: "", variantId: "", sent, market })
const wave = (id: string, rows: ReturnType<typeof row>[], approved: boolean, open = true): Wave => ({
  wave: id, createdAt: null, lane: "", size: rows.length, rows, approved: approved ? { by: "a", at: "2026-12-12T00:00:00Z" } : null, previews: [], number: id, sent: 0, open,
})
const line = (o: Partial<LineState> = {}): LineState => ({ paused: false, dailyCap: 10, quietStart: "20:00", quietEnd: "09:00", tz: "Africa/Khartoum", stoppedWaves: [], sentToday: 2, ...o })

test("an unknown brand falls back to hogwarts", () => {
  assert.equal(queueBrandOf("mkan"), "mkan")
  assert.equal(queueBrandOf("souq"), DEFAULT_BRAND)
  assert.equal(queueBrandOf(null), DEFAULT_BRAND)
})

test("a brand's loop reads the numbers and the channels that are on", () => {
  const cfg = emptyConfig("outreach")
  cfg.numbers = { ...cfg.numbers, stockFloor: 20, digestEvery: 10, dailyCap: 8, quietStart: "20:00", quietEnd: "09:00" }
  cfg.brands = { mkan: { networks: { whatsapp: { on: true }, email: { on: false } } } }
  const doc: LoopDoc = { loop: "outreach", version: 4, updatedAt: "", updatedBy: "", config: cfg }
  assert.deepEqual(brandLoop(doc, "mkan"), { stockFloor: 20, digestEvery: 10, dailyCap: 8, quietStart: "20:00", quietEnd: "09:00", channels: ["whatsapp"], configVersion: 4 })
  assert.deepEqual(brandLoop(doc, "kun")?.channels, [])
  assert.equal(brandLoop(null, "mkan"), null)
})

test("sends since the digest count within the group of ten", () => {
  assert.equal(sinceDigest(0, 10), 0)
  assert.equal(sinceDigest(7, 10), 7)
  assert.equal(sinceDigest(10, 10), 0)
  assert.equal(sinceDigest(23, 10), 3)
  assert.equal(sinceDigest(5, 0), 0)
})

test("the funnel version is the highest vN a variant names, else none", () => {
  assert.equal(funnelVersion(["opener-v1", "opener-v2"]), 2)
  assert.equal(funnelVersion(["v3", "a"]), 3)
  assert.equal(funnelVersion(["gulf-a", "ev"]), null)
  assert.equal(funnelVersion([]), null)
})

test("the next sends are the unsent schools, approved lists first, each once", () => {
  const waves = [wave("w1", [row("a", true), row("b"), row("c")], false), wave("w2", [row("d"), row("b")], true), wave("w0", [row("z")], true, false)]
  assert.deepEqual(nextSends(waves).map((s) => s.companyId), ["d", "b", "c"])
  assert.deepEqual(nextSends(waves).map((s) => s.approved), [true, true, false])
  assert.equal(nextSends(waves, 2).length, 2)
  assert.equal(stockCount(waves), 3)
  assert.deepEqual(nextSends([]), [])
})

test("a school reads the body of its own list and variant", () => {
  const body = { variantId: "v2", lane: "whatsapp", lang: "ar", subject: "", body: "hello", video: null }
  const w: Wave = { ...wave("w1", [{ ...row("a"), variantId: "v2" }], true), previews: [body] }
  const [send] = nextSends([w])
  assert.deepEqual([send?.wave, send?.variantId], ["w1", "v2"])
  assert.equal(previewOf([w], send!), body)
  assert.equal(previewOf([w], { wave: "w9", variantId: "v2" }), null)
  assert.equal(previewOf([w], { wave: "w1", variantId: "v9" }), null)
})

test("a send is allowed while the line runs and today's cap is not reached", () => {
  assert.equal(canSendNow(line()), true)
  assert.equal(canSendNow(line({ paused: true })), false)
  assert.equal(canSendNow(line({ sentToday: 10 })), false)
  assert.equal(canSendNow(null), false)
})

test("a lane draws the records the app has for it, and nothing otherwise", () => {
  assert.equal(laneBody("hogwarts", "schools"), "schools")
  assert.equal(laneBody("databayt", "funding"), "funding")
  assert.equal(laneBody("mkan", "funding"), "none")
  assert.equal(laneBody("mkan", "brokers"), "brokers")
  assert.equal(laneBody("kun", "studios"), "none")
})

test("sponsors and funding split one brand's programmes by type", () => {
  const all = [
    { beneficiary: "HOGWARTS", type: "SPONSOR" },
    { beneficiary: "HOGWARTS", type: "GRANT" },
    { beneficiary: "DATABAYT", type: "SPONSOR" },
    { beneficiary: null, type: "GRANT" },
  ]
  assert.deepEqual(programsOf(all, "hogwarts", "sponsors"), [all[0]])
  assert.deepEqual(programsOf(all, "hogwarts", "funding"), [all[1]])
  assert.deepEqual(programsOf(all, "databayt", "funding"), [])
})
