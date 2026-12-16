// node --test src/components/voice/turn-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { dictationRow, replyRow } from "./turn-pure.ts"

test("dictationRow: offsets from the release, rounded", () => {
  const r = dictationRow({ release: 1000, text: 1850.4, cleaned: 2400.6 }, { lang: "ar", model: "base", audioMs: 6000.2 })
  assert.deepEqual(r, { mode: "dictation", lang: "ar", model: "base", audio_ms: 6000, ms: { transcript: 850, cleaned: 1401 } })
})

test("dictationRow: a missing cleanup and missing meta are left out", () => {
  const r = dictationRow({ release: 10, text: 510 }, {})
  assert.deepEqual(r, { mode: "dictation", ms: { transcript: 500 } })
  assert.equal("cleaned" in r.ms, false)
  assert.equal("lang" in r, false)
})

test("dictationRow: a mark before the release clamps to 0", () => {
  assert.equal(dictationRow({ release: 500, text: 400 }, { audioMs: -5 }).ms.transcript, 0)
  assert.equal(dictationRow({ release: 500, text: 400 }, { audioMs: -5 }).audio_ms, 0)
})

test("replyRow: offsets from the send", () => {
  const r = replyRow({ send: 100, firstToken: 700, firstSentence: 1100, spoken: 1500, speechEnd: 6100 }, { gate: "g-1", lang: "en" })
  assert.deepEqual(r, { mode: "reply", lang: "en", gate: "g-1", ms: { first_token: 600, first_sentence: 1000, audio_ready: 1400, audio_end: 6000 } })
})

test("replyRow: missing marks are omitted, early ones clamp to 0", () => {
  const r = replyRow({ send: 100, firstToken: 50, speechEnd: 300 }, {})
  assert.deepEqual(r, { mode: "reply", ms: { first_token: 0, audio_end: 200 } })
})

test("a non-finite mark is treated as missing", () => {
  const r = replyRow({ send: 0, firstToken: Number.NaN }, {})
  assert.deepEqual(r.ms, {})
})

test("dictationRow: the microphone and speech model timings ride along when measured", () => {
  const row = dictationRow({ release: 100, text: 900 }, { micMs: 120, stoppedMs: 30, decodeMs: 700 })
  assert.deepEqual(row.ms, { transcript: 800, mic: 120, stopped: 30, decode: 700 })
})

test("dictationRow: early is written only for words decoded before the release", () => {
  assert.equal(dictationRow({ release: 0, text: 90 }, { early: true }).early, true)
  assert.equal("early" in dictationRow({ release: 0, text: 900 }, { early: false }), false)
})
