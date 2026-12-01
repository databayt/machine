// node --test (Node strips the types; no runner dependency).
import assert from "node:assert/strict"
import { test } from "node:test"

import { issueWeights, rankForIssue, relevance, words } from "./issue-rank.ts"

const issue = { title: "Scrape leads from Facebook groups", labels: ["sales", "P1"], body: "We need the contact gap filled." }
const cards = [
  { title: "Edit video", description: "Cut a reel from footage" },
  { title: "Lead scraping", description: "Scrape leads, enrich them" },
  { title: "Funnel", description: "Follow up the sales leads" },
]
const text = (c: (typeof cards)[number]) => `${c.title} ${c.description}`

test("the card that shares the title's words comes first", () => {
  const out = rankForIssue(cards, issue, text).map((c) => c.title)
  assert.equal(out[0], "Lead scraping")
  assert.equal(out[1], "Funnel")
  assert.equal(out[2], "Edit video")
})

test("a title or label word outweighs a body word", () => {
  const w = issueWeights(issue)
  assert.ok((w.get("leads") ?? 0) > (w.get("contact") ?? 0))
  assert.ok((w.get("sales") ?? 0) > (w.get("gap") ?? 0))
})

test("no issue, or nothing to read in it, leaves the order alone", () => {
  assert.deepEqual(rankForIssue(cards, null, text), cards)
  assert.deepEqual(rankForIssue(cards, { title: "", labels: [], body: "" }, text), cards)
})

test("equal scores keep their order", () => {
  const out = rankForIssue(["b", "a", "c"], { title: "zzz", labels: [], body: "" }, (x) => x)
  assert.deepEqual(out, ["b", "a", "c"])
})

test("words: stop words go, Arabic stays, near forms match", () => {
  assert.deepEqual(words("Fix the login of الطالب"), ["login", "الطالب"])
  assert.ok(relevance(new Map([["skills", 3]]), "the skill kit") > 0)
  assert.equal(relevance(new Map([["cat", 3]]), "category"), 0, "short words match exactly only")
})

test("Arabic issues rank Arabic cards", () => {
  const ar = [
    { t: "مونتاج الفيديو" },
    { t: "تأهيل العملاء المحتملين" },
  ]
  const out = rankForIssue(ar, { title: "تأهيل العملاء", labels: [], body: "" }, (x) => x.t)
  assert.equal(out[0].t, "تأهيل العملاء المحتملين")
})
