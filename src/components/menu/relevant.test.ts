// node --test (Node strips the types; no runner dependency).
import assert from "node:assert/strict"
import { test } from "node:test"

import type { CatalogItem } from "../catalog/types.ts"
import { catalogKeywords, pickRelevant } from "./relevant.ts"
import type { Workflow } from "./workflow-card.tsx"

const wf = (title: string, description: string): Workflow => ({ key: title, category: "x", title, description, href: "/", howHref: "/" })
const workflows = [
  wf("Edit video", "Cut a reel from footage"),
  wf("Translate the interface", "Arabic and English dictionaries, RTL layout"),
  wf("Scrape leads", "Enrich the contact gap"),
]
const keywords = ["scrap", "funnel", "lang", "responsive", "deploy", "report", "qa"]
const issue = { title: "Arabic RTL layout broken on mobile", labels: ["bug"], body: "" }

test("an Arabic RTL mobile issue picks lang and responsive, not unrelated words", () => {
  const out = pickRelevant({ issue, workflows, keywords })
  const words = out.keywords.map((k) => k.word)
  assert.ok(words.includes("lang") && words.includes("responsive"))
  assert.ok(!words.includes("scrap") && !words.includes("funnel"))
  assert.equal(out.workflows[0].title, "Translate the interface")
})

test("zero-score items are excluded and at most max are returned", () => {
  const out = pickRelevant({ issue, workflows, keywords, max: 2 })
  assert.ok(out.keywords.length <= 2)
  assert.ok(!out.workflows.some((w) => w.title === "Scrape leads"))
})

test("no match, or no issue, falls back to the head of the order", () => {
  const none = { title: "Zzz qqq", labels: [], body: "" }
  for (const i of [none, null]) {
    const out = pickRelevant({ issue: i, workflows, keywords })
    assert.deepEqual(out.workflows.map((w) => w.title), ["Edit video", "Translate the interface"])
    assert.deepEqual(out.keywords.map((k) => k.word), ["scrap", "funnel", "lang"])
  }
})

test("a block of the issue's own repo beats the same match in another repo", () => {
  const blocks = [
    { repo: "mkan", block: "booking" },
    { repo: "hogwarts", block: "booking" },
  ]
  const i = { title: "Booking page fails", labels: [], body: "" }
  const out = pickRelevant({ issue: { ...i, repo: "hogwarts" }, workflows: [], keywords: [], blocks, max: 1 })
  assert.deepEqual(out.keywords, [{ word: "booking", kind: "block", repo: "hogwarts" }])
})

test("a third item far below the best is dropped", () => {
  const i = { title: "deploy production", labels: ["deploy"], body: "" }
  const out = pickRelevant({ issue: i, workflows: [], keywords: ["deploy", "report", "qa"] })
  assert.deepEqual(out.keywords.map((k) => k.word), ["deploy"])
})

test("catalogKeywords dedupes across items", () => {
  const items = [{ keywords: ["a", "B"] }, { keywords: ["b", " c "] }] as unknown as CatalogItem[]
  assert.deepEqual(catalogKeywords(items), ["a", "B", "c"])
})
