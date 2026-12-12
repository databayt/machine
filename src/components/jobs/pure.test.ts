// node --test src/components/jobs/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { byRank, canReschedule, countJobs, doneLine, groupJobs, itemHref, jobByKey, modesOf, platformLabel, rankOf, relative, scheduleLine, validMode, summary, timeChange, toneOf, validTime, whenLine } from "./pure.ts"
import type { Job } from "./types.ts"

const job = (key: string, over: Partial<Job> = {}): Job => ({
  key, platform: "launchd", repo: "databayt/kun", owner: "kun", schedule: "daily", cron: null, next: null, time: null, purpose: "", state: "ok", why: "",
  needsHuman: false, lastOk: null, issue: null, label: null, logs: null, paused: false, actions: ["run", "log"], modes: null, mode: null, at: null, every: null, waiting: null, lastRun: null, ...over,
})

test("rank: red, needs a person, stale and warn, running, paused, unknown, ok", () => {
  const list = [
    job("ok"), job("unknown", { state: "unknown" }), job("paused", { state: "paused" }), job("running", { state: "running" }),
    job("warn", { state: "warn" }), job("stale", { state: "stale" }), job("human", { state: "unknown", needsHuman: true }), job("red", { state: "red" }),
  ]
  assert.deepEqual([...list].sort(byRank).map((j) => j.key), ["red", "human", "stale", "warn", "running", "paused", "unknown", "ok"])
  assert.equal(rankOf({ state: "red", needsHuman: true }), 0)
})

test("tone: one colour per state", () => {
  assert.deepEqual(["red", "warn", "stale", "running", "ok", "paused", "unknown", "x"].map((s) => toneOf({ state: s })), ["red", "amber", "amber", "amber", "green", "blue", "gray", "gray"])
})

test("groups follow the platform order, are sorted inside and skip the empty ones", () => {
  const list = [job("c", { platform: "cf" }), job("b", { platform: "gh", state: "red" }), job("a", { platform: "launchd" }), job("z", { platform: "launchd", state: "red" }), job("n", { platform: "newthing" })]
  const g = groupJobs(list)
  assert.deepEqual(g.map((x) => x.platform), ["launchd", "gh", "cf", "newthing"])
  assert.deepEqual(g[0].jobs.map((j) => j.key), ["z", "a"])
})

test("counts and the quiet line leave out zeros but keep the total", () => {
  const list = [job("a", { state: "red" }), job("b", { state: "red" }), job("c", { state: "paused" }), job("d")]
  assert.deepEqual(countJobs(list), { red: 2, paused: 1, total: 4 })
  assert.equal(summary(countJobs(list), false), "2 red · 1 paused · 4 jobs")
  assert.equal(summary({ red: 0, paused: 0, total: 9 }, false), "9 jobs")
  assert.equal(summary({ red: 1, paused: 0, total: 9 }, true), "1 متعطّلة · 9 مهمة")
})

test("relative time reads both ways and tolerates nothing", () => {
  const now = Date.parse("2026-12-05T10:00:00Z")
  assert.equal(relative("2026-12-05T12:00:00Z", now, false), "in 2 hours")
  assert.equal(relative("2026-12-02T10:00:00Z", now, false), "3 days ago")
  assert.equal(relative(null, now, false), "")
  assert.equal(relative("garbage", now, false), "")
  assert.ok(relative("2026-12-05T12:00:00Z", now, true).length > 0)
  assert.equal(whenLine({ schedule: "Mon 09:30", next: "2026-12-07T10:00:00Z" }, now, false), "Mon 09:30 · in 2 days")
  assert.equal(whenLine({ schedule: "always on", next: null }, now, false), "always on")
})

test("lookup, labels and the address", () => {
  const list = [job("a b/c")]
  assert.equal(jobByKey(list, "a b/c")?.key, "a b/c")
  assert.equal(jobByKey(list, null), null)
  assert.equal(jobByKey(list, "x"), null)
  assert.equal(itemHref("ar", "gh:databayt/kun/x.yml"), "/ar/jobs/?item=gh%3Adatabayt%2Fkun%2Fx.yml")
  assert.equal(platformLabel("launchd", false), "On this Mac")
  assert.equal(platformLabel("launchd", true), "على الجهاز")
  assert.equal(platformLabel("newthing", false), "newthing")
  assert.equal(doneLine("pause", false), "Paused.")
})

test("a time is HH:MM, and only a launchd job that reports one can be moved", () => {
  for (const ok of ["00:00", "08:30", "19:05", "23:59"]) assert.ok(validTime(ok), ok)
  for (const bad of ["", "8:30", "24:00", "12:60", "12-30", "1230", "08:30:00", " 08:30", "ab:cd"]) assert.ok(!validTime(bad), bad)
  assert.ok(canReschedule(job("a", { time: "08:00" })))
  assert.ok(!canReschedule(job("a", { time: null })))
  assert.ok(!canReschedule(job("a", { time: undefined })))
  assert.ok(!canReschedule(job("a", { time: "8:00" })))
  assert.ok(!canReschedule(job("a", { platform: "hermes", time: "08:00" })))
  assert.equal(timeChange({ time: "08:00" }, "09:15"), "09:15")
  assert.equal(timeChange({ time: "08:00" }, "08:00"), null)
  assert.equal(timeChange({ time: "08:00" }, "9:15"), null)
  assert.equal(doneLine("reschedule", false), "Time changed.")
})

test("scheduleLine tells auto, daily and interval in both languages", () => {
  assert.equal(scheduleLine(job("a", { mode: "auto", waiting: "waiting: on battery" }), false), "Auto · waiting: on battery")
  assert.equal(scheduleLine(job("a", { mode: "auto" }), false), "Auto")
  assert.equal(scheduleLine(job("a", { mode: "time", at: "08:00" }), false), "Daily at 08:00")
  assert.equal(scheduleLine(job("a", { mode: "interval", every: 4 }), false), "Every 4 hours")
  assert.equal(scheduleLine(job("a", { mode: "interval", every: 4 }), true), "كل 4 ساعات")
  assert.equal(scheduleLine(job("a"), false), "")
})

test("modesOf: its own list, time + interval for plain launchd, none elsewhere", () => {
  assert.deepEqual(modesOf(job("a", { modes: ["auto", "time", "interval"] })), ["auto", "time", "interval"])
  assert.deepEqual(modesOf(job("a")), ["time", "interval"])
  assert.deepEqual(modesOf(job("a", { platform: "gh" })), [])
  assert.deepEqual(modesOf(job("a", { modes: ["bogus"] })), ["time", "interval"])
})

test("validMode: auto takes nothing, time is HH:MM, interval is 1 to 24", () => {
  assert.ok(validMode("auto") && validMode("time", "08:30") && validMode("interval", "24") && validMode("interval", "1"))
  assert.ok(!validMode("auto", "1") && !validMode("time", "8:30") && !validMode("time") && !validMode("interval", "0") && !validMode("interval", "25") && !validMode("interval", "1.5") && !validMode("interval", "") && !validMode("cron", "1"))
})
