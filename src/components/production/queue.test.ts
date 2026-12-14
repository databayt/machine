// node --test src/components/production/queue.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { ageDays, dayWords, levelWord, paidWord, queueLine } from "./queue-pure.ts"
import { STRIP_SOURCES, openTab, parseSettings, videoTabs } from "./settings-pure.ts"

const NOW = Date.parse("2026-12-14T12:00:00Z")

test("days are counted whole and never negative", () => {
  assert.equal(ageDays("2026-12-04T08:31:03.145Z", NOW), 10)
  assert.equal(ageDays("2026-12-14T00:00:00Z", NOW), 0)
  assert.equal(ageDays("2027-01-01T00:00:00Z", NOW), 0)
  assert.equal(ageDays("not a date", NOW), 0)
})

test("days read as plain words in both languages", () => {
  assert.deepEqual([0, 1, 5, 21].map((n) => dayWords(n, false)), ["today", "1 day", "5 days", "21 days"])
  assert.deepEqual([0, 1, 2, 3, 10, 11, 21].map((n) => dayWords(n, true)), ["اليوم", "يوم", "يومان", "3 أيام", "10 أيام", "11 يوماً", "21 يوماً"])
  assert.equal(dayWords(2, true, true), "يومين")
})

test("a gate says its wait, a next row says its age", () => {
  const gate = { kind: "gate", stage: "script", days: 21, since: "2026-11-22T20:08:25Z" }
  assert.equal(queueLine(gate, false, NOW), "script gate · 21 days")
  assert.equal(queueLine(gate, true, NOW), "بوابة script · 21 يوماً")
  // A gate without days counts from its start.
  assert.equal(queueLine({ ...gate, days: null }, false, NOW), "script gate · 21 days")
  // A series row reads like a gate.
  assert.equal(queueLine({ ...gate, kind: "series", days: 4 }, false, NOW), "script gate · 4 days")
  const next = { kind: "next", stage: "storyboard", days: null, since: "2026-12-11T12:00:00Z" }
  assert.equal(queueLine(next, false, NOW), "next: storyboard · 3 days ago")
  assert.equal(queueLine(next, true, NOW), "التالي: storyboard · منذ 3 أيام")
  assert.equal(queueLine({ ...next, since: "2026-12-14T01:00:00Z" }, false, NOW), "next: storyboard · today")
})

test("levels and paid tools never invite a spend", () => {
  assert.equal(levelWord("ok").en, "ready")
  assert.equal(levelWord("warn").en, "warning")
  assert.equal(levelWord("fail").en, "needs a fix")
  assert.equal(levelWord("odd").en, "needs a fix")
  assert.equal(paidWord(true).en, "set up")
  assert.equal(paidWord(false).en, "not set up: needs a decision")
})

const L = (en: string) => ({ en, ar: en })
const DOC = parseSettings({
  tabs: [
    { id: "film", label: L("Films"), source: "ledger", when: { subs: ["production", "script"] } },
    { id: "queue", label: L("Queue"), source: "video-queue", when: { subs: ["production"] } },
    { id: "odd", label: L("Odd"), source: "from-the-future" },
    { id: "tools", label: L("Tools"), source: "video-tools" },
    { id: "jobs", label: L("Jobs"), source: "team-jobs", when: { subs: ["production"], repos: ["hogwarts", "mkan"] } },
    { id: "style", label: L("Style"), groups: [{ key: "look", label: L("Look"), options: [{ value: "a", label: L("A") }] }] },
  ],
  jobs: [
    { key: "video-gates", label: L("Gates"), subs: ["production"] },
    { key: "hermes:mkan-tiktok-sweep", label: L("Sweep"), subs: ["production"], repos: ["mkan"] },
  ],
  open: "queue",
})!

test("the strip hides a tab whose source it cannot draw, and shows the rest per sub and repo", () => {
  assert.ok(STRIP_SOURCES.includes("video-queue") && STRIP_SOURCES.includes("video-tools") && STRIP_SOURCES.includes("team-jobs"))
  const ids = (sub: string, repo: string) => videoTabs(DOC, { sub, repo, block: "" }).map((t) => t.id)
  assert.deepEqual(ids("production", "hogwarts"), ["film", "queue", "tools", "jobs", "style"])
  assert.deepEqual(ids("script", "hogwarts"), ["film", "tools", "style"])
  assert.deepEqual(ids("", "hogwarts"), ["film", "queue", "tools", "jobs", "style"], "no sub narrows nothing")
  assert.deepEqual(ids("production", "kun"), ["film", "queue", "tools", "style"], "a repo outside `when.repos` hides Jobs")
})

test("a Jobs tab with no job for the selection is left out", () => {
  const bare = { ...DOC, jobs: [{ key: "x", label: L("x"), subs: ["voiceover"], repos: null, confirm: null }] }
  assert.ok(!videoTabs(bare, { sub: "production", repo: "hogwarts", block: "" }).some((t) => t.id === "jobs"))
})

test("the strip opens on kun's tab only when it is on screen", () => {
  assert.equal(openTab(DOC, videoTabs(DOC, { sub: "production", repo: "hogwarts", block: "" })), "queue")
  assert.equal(openTab(DOC, videoTabs(DOC, { sub: "script", repo: "hogwarts", block: "" })), null)
  assert.equal(openTab({ open: null }, []), null)
})
