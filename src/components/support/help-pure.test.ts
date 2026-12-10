// node --test src/components/support/help-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { helpCopy } from "./config-help.ts"
import { clock, doorName, doorTone, doorWords, doorsOf, emptyReports, reportRef, sentence, timesAsked } from "./help-pure.ts"
import type { Channel } from "./types.ts"

const door = (d: string, over: Partial<Channel> = {}): Channel => ({ door: d, ok: null, reason: null, lastAt: null, count24h: 0, latest: [], ...over })

test("a report is named by repo and number", () => {
  assert.equal(reportRef({ repo: "hogwarts", number: 12 }), "hogwarts#12")
  assert.deepEqual(sentence(helpCopy.sentenceTake, "hogwarts#12"), { en: "Take report hogwarts#12", ar: "اقبل البلاغ hogwarts#12" })
})

test("door health: one tone, the state and why", () => {
  assert.equal(doorTone(door("a", { ok: true })), "ok")
  assert.equal(doorTone(door("a", { ok: false })), "fail")
  assert.equal(doorTone(door("a")), "none")
  assert.equal(doorWords({ ok: true, reason: "error" }).why, null, "a working door has nothing to explain")
  assert.equal(doorWords({ ok: false, reason: "no-access" }).why?.en, "Kun needs Full Disk Access")
  assert.equal(doorWords({ ok: null, reason: "not-wired" }).state.en, "Not known")
  assert.equal(doorWords({ ok: false, reason: "something-new" }).why, null)
  assert.deepEqual(doorName("zzz"), { en: "zzz", ar: "zzz" })
})

test("each channels tab draws its doors", () => {
  const all = ["whatsapp", "chatbot", "report", "help"].map((d) => door(d))
  assert.deepEqual(doorsOf("whatsapp", all).map((d) => d.door), ["whatsapp"])
  assert.deepEqual(doorsOf("chatbot", all).map((d) => d.door), ["chatbot"])
  assert.deepEqual(doorsOf("doors", all).map((d) => d.door), ["report", "help"])
  assert.equal(doorsOf("health", all).length, 4)
})

test("clock, times asked and the empty lines", () => {
  assert.equal(clock(130.2), "2:10")
  assert.equal(clock(9), "0:09")
  assert.equal(clock(null), "")
  assert.equal(timesAsked({ count: 1 }), "")
  assert.equal(timesAsked({ count: 3 }), "3×")
  assert.equal(emptyReports("fixing").en, "Nothing is being fixed.")
})

test("every string of the help copy has both languages", () => {
  const walk = (o: unknown, path: string): void => {
    const c = o as { en?: unknown; ar?: unknown }
    if (typeof c.en === "string" || typeof c.ar === "string") {
      assert.ok(typeof c.en === "string" && c.en && typeof c.ar === "string" && c.ar, path)
      return
    }
    for (const [k, v] of Object.entries(o as object)) walk(v, `${path}.${k}`)
  }
  walk(helpCopy, "helpCopy")
})
