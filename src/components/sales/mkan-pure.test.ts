// node --test src/components/sales/mkan-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { barWidth, convText, mkanFeedOfSource, parseBrokers, parseFunnel, parseViewings, waitedText } from "./mkan-pure.ts"

test("a mkan-<feed> source draws its feed; anything else draws none", () => {
  assert.equal(mkanFeedOfSource("mkan-funnel"), "funnel")
  assert.equal(mkanFeedOfSource("mkan-viewings"), "viewings")
  assert.equal(mkanFeedOfSource("mkan-brokers"), "brokers")
  assert.equal(mkanFeedOfSource("mkan-crm"), null)
  assert.equal(mkanFeedOfSource("sales-funnel"), null)
  assert.equal(mkanFeedOfSource(null), null)
})

test("a feed is read defensively: junk is blank, never a crash", () => {
  assert.deepEqual(parseFunnel(null), { rows: [], math: "", act: null })
  assert.deepEqual(parseViewings("x"), [])
  assert.deepEqual(parseBrokers({ rows: [null, { home: "H", hours: "x" }] }), [
    { home: "", broker: "", askedAt: "", hours: 0 },
    { home: "H", broker: "", askedAt: "", hours: 0 },
  ])
  const f = parseFunnel({ rows: [{ stage: "people", count7: 12, count30: 40, conv: null, medianWait: "3 h" }, { stage: "picked", count7: 6.4, conv: 0.5 }], math: "m", act: "do" })
  assert.deepEqual(f.rows.map((r) => [r.stage, r.count7, r.count30, r.conv]), [["people", 12, 40, null], ["picked", 6, 0, 0.5]])
  assert.equal(f.act, "do")
  assert.equal(parseViewings({ rows: [{ day: "tomorrow", time: "09:00", home: "H", tenant: "•••456" }] })[0].day, "tomorrow")
  assert.equal(parseViewings({ rows: [{ day: "later" }] })[0].day, "today")
})

test("waits and shares read short", () => {
  assert.equal(waitedText(30), "30 h")
  assert.equal(waitedText(72), "3 d")
  assert.equal(convText(0.256), "26%")
  assert.equal(convText(null), "-")
})

test("bars: proportional, a small count stays visible, zero stays empty", () => {
  assert.equal(barWidth(50, 100), 50)
  assert.equal(barWidth(1, 3000), 2)
  assert.equal(barWidth(0, 100), 0)
  assert.equal(barWidth(5, 0), 0)
})
