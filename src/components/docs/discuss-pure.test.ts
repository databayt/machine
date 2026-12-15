// node --test src/components/docs/discuss-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import type { FlowStep, Page } from "./config.ts"
import { discussPrompt, MAX_TEXT, pagePrompt, type DiscussSettings } from "./discuss-pure.ts"
import { CHAT_CHART } from "./stations/chat-chart.ts"
import { CHAT_DETAIL } from "./stations/chat-detail.ts"

const settings: DiscussSettings = { front: "haiku", model_policy: "auto", fallback: "ask", aware: true, askFirst: false, autoStart: true }
const step = (CHAT_CHART[6].steps[0]) as FlowStep
const part = CHAT_CHART[6].head

test("the prompt names the step, its part, its approach, its code and the current settings", () => {
  const p = discussPrompt(step, part, CHAT_DETAIL[step.text.en], settings, "should it also read the repo?")
  assert.match(p, /Step: "The gate reads every word"/)
  assert.match(p, /part "7\. Understand"/)
  assert.match(p, /Why this way: /)
  assert.match(p, /When it fails: /)
  assert.match(p, /- gate\/prepare\.ts runPrepare/)
  assert.match(p, /First layer: haiku/)
  assert.match(p, /When Claude is unavailable: ask/)
  assert.match(p, /Company context in a new chat: on/)
  assert.match(p, /Ask what is missing before a run: off/)
  // askFirst off: starting by itself is off whatever was stored
  assert.match(p, /Start by itself when it has everything: off/)
  assert.match(p, /should it also read the repo\?$/)
})

test("it says the repo is machine and that this is a discussion: plan, change nothing yet", () => {
  const p = discussPrompt(step, part, CHAT_DETAIL[step.text.en], settings, "x")
  assert.match(p, /This is a discussion\. Plan only: change nothing yet/)
  assert.match(p, /Repo: machine\./)
})

test("every card has a prompt; a question names what it decides and an issue is listed as one", () => {
  for (const ph of CHAT_CHART) {
    const walk = (s: FlowStep[]) =>
      s.forEach((x) => {
        const d = CHAT_DETAIL[x.text.en]
        assert.ok(d, x.text.en)
        const p = discussPrompt(x, ph.head, d, settings, "")
        assert.match(p, new RegExp(`Step: "${x.text.en.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`))
        if (x.kind === "ask" && d.does) assert.match(p, /What it decides: /)
        x.branches?.forEach((b) => walk(b.steps))
      })
    walk(ph.steps)
  }
})

test("an empty line opens the discussion on the step, and a long one is cut", () => {
  assert.match(discussPrompt(step, part, CHAT_DETAIL[step.text.en], settings, "   "), /nothing yet: open the discussion on this step/)
  const p = discussPrompt(step, part, CHAT_DETAIL[step.text.en], settings, "a".repeat(MAX_TEXT + 500))
  assert.equal(p.split("\n").at(-1)!.length, MAX_TEXT)
})

const page: Page = {
  id: "compute-x",
  title: { en: "Buy", ar: "الشراء" },
  lead: { en: "What to buy.", ar: "ماذا نشتري." },
  blocks: [
    { head: { en: "Options", ar: "خيارات" }, items: [{ en: "A Mac Studio", ar: "ماك ستوديو" }] },
    { track: [{ text: { en: "Quote asked", ar: "طُلب عرض" }, code: "x", status: "planned" }] },
    { discuss: true },
  ],
}

test("a page prompt carries the page, asks for a recommendation and stays plan only", () => {
  const p = pagePrompt(page, "  is 36 GB enough?  ")
  assert.match(p, /Plan only: change nothing yet/)
  assert.match(p, /"Buy" \(id compute-x/)
  assert.match(p, /Options:\n- A Mac Studio/)
  assert.match(p, /- \[planned\] Quote asked/)
  assert.match(p, /one recommendation and the two strongest reasons/)
  assert.match(p, /is 36 GB enough\?$/)
  assert.doesNotMatch(p, /ماك/)
})

test("a page prompt with no words opens the discussion, and long words are cut", () => {
  assert.match(pagePrompt(page, ""), /\(nothing yet: open the discussion on this page/)
  assert.ok(pagePrompt(page, "x".repeat(MAX_TEXT + 500)).endsWith("x".repeat(MAX_TEXT)))
})
