// node --test src/components/registry/format.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import type { MachineStatus } from "../network/types.ts"
import { ago, buildParams, cpuName, DEFAULT_FORM, derive, duration, failureOf, gateLine, gb, poolTotals, registerCodeOf, resourcesLine, sortMachines, summary, withOnline } from "./format.ts"

const GIB = 1024 ** 3

test("sizes read as whole GB, one decimal under ten", () => {
  assert.equal(gb(48 * GIB), "48 GB")
  assert.equal(gb(7.5 * GIB), "7.5 GB")
  assert.equal(gb(undefined), "?")
})

test("processor names are short", () => {
  assert.equal(cpuName("Apple M4 Pro"), "M4 Pro")
  assert.equal(cpuName("AMD Ryzen 9 7950X 16-Core Processor"), "Ryzen 9 7950X")
  assert.equal(cpuName("Intel(R) Core(TM) i7-1165G7 @ 2.80GHz"), "i7-1165G7")
})

test("the card line, in both languages", () => {
  const r = {
    cpu: { model: "Apple M4 Pro", cores: 14 },
    ramTotal: 48 * GIB,
    gpu: [{ name: "Apple M4 Pro", cores: 20 }],
    diskFree: 120 * GIB,
    power: { onAc: true },
  }
  assert.equal(summary(r, false), "M4 Pro · 14 cores · 48 GB RAM · 20-core GPU · 120 GB free · on power")
  assert.match(summary(r, true), /^M4 Pro · 14 أنوية · 48 GB ذاكرة · 20 نواة رسومية · 120 GB متاح · على الكهرباء$/)
  assert.equal(summary({ power: { onAc: false, batteryPercent: 54 } }, false), "battery 54%")
  assert.equal(summary(null, false), "No readings yet")
  assert.equal(summary({ gpu: [{ name: "NVIDIA GeForce RTX 4090", vramBytes: 24 * GIB }] }, false), "RTX 4090")
})

const m = (over: Partial<MachineStatus>): MachineStatus => ({
  login: "x", name: "X", os: "macos", departments: [], lastSeenAt: null, healthOk: null, currentTask: null,
  resources: null, share: null, online: true, readinessPercent: null, gate: null, ...over,
})

test("the pool row counts only machines that are online", () => {
  const t = poolTotals([
    m({ resources: { ramFree: 10 * GIB, gpu: [{ name: "a" }] }, share: { enabled: true, kinds: ["encode"], idleMinutes: 10 } }),
    m({ resources: { ramFree: 6 * GIB } }),
    m({ online: false, resources: { ramFree: 100 * GIB, gpu: [{ name: "b" }, { name: "c" }] }, share: { enabled: true, kinds: [], idleMinutes: 10 } }),
  ])
  assert.deepEqual(t, { online: 2, sharing: 1, ramFree: 16 * GIB, gpus: 1 })
})

test("the gate line", () => {
  assert.equal(gateLine(null), null)
  assert.deepEqual(gateLine({ pass: true, failing: [], at: "t" }), { pass: true, left: 0 })
  assert.deepEqual(gateLine({ pass: false, failing: ["a", "b"], at: "t" }), { pass: false, left: 2 })
})

test("times", () => {
  const now = Date.parse("2026-11-22T12:00:00Z")
  assert.equal(ago("2026-11-22T11:55:00Z", now, "en"), "5 minutes ago")
  assert.equal(ago(null, now, "en"), "")
  assert.equal(duration(30), "30 s")
  assert.equal(duration(125), "2 min")
  assert.equal(duration(3900), "1 h 5 min")
})

test("job parameters are built and checked with kun's schemas", () => {
  assert.deepEqual(buildParams("encode", DEFAULT_FORM), { preset: "h264-web" })
  assert.deepEqual(buildParams("transcribe", { ...DEFAULT_FORM, language: " AR ", model: "small" }), { format: "srt", model: "small", language: "ar" })
  assert.deepEqual(buildParams("transcribe", DEFAULT_FORM), { format: "srt" })
  assert.equal(buildParams("transcribe", { ...DEFAULT_FORM, language: "arabic" }), null)
  assert.deepEqual(buildParams("render", { ...DEFAULT_FORM, frameStart: "1", frameEnd: "24" }), { engine: "eevee", frameStart: 1, frameEnd: 24, format: "mp4" })
  assert.equal(buildParams("render", { ...DEFAULT_FORM, frameStart: "10", frameEnd: "5" }), null)
  assert.equal(buildParams("render", { ...DEFAULT_FORM, frameStart: "", frameEnd: "x" }), null)
})

test("a failed team read is told apart: no token, a refused token, or no connection", () => {
  assert.equal(failureOf("anything", false), "no-token")
  assert.equal(failureOf("no machine token: ask Abdout for one and paste it in settings", true), "no-token")
  assert.equal(failureOf('kun answered 401: {"error":"unauthorized"}', true), "auth")
  assert.equal(failureOf('kun answered 403: {"error":"login_taken"}', null), "auth")
  assert.equal(failureOf("could not reach kun: connection refused", true), "unreachable")
  assert.equal(failureOf('kun answered 503: down', true), "unreachable")
  assert.equal(failureOf(null, null), "unreachable")
})

test("a registration answer is read as its code", () => {
  assert.equal(registerCodeOf("login_taken"), "login_taken")
  assert.equal(registerCodeOf(new Error("gh_not_signed_in")), "gh_not_signed_in")
  assert.equal(registerCodeOf("bad_github_token"), "bad_github_token")
  assert.equal(registerCodeOf("something odd"), "other")
})

const NOW = Date.parse("2026-12-08T12:00:00Z")
const mk = (name: string, online: boolean, lastSeenAt: string | null) => ({ name, online, lastSeenAt, resources: null })

test("a snapshot's online flag only counts when the last seen time is recent", () => {
  assert.equal(withOnline(mk("a", true, "2026-12-08T11:50:00Z"), NOW).online, true)
  assert.equal(withOnline(mk("a", true, "2026-12-08T11:30:00Z"), NOW).online, false)
  assert.equal(withOnline(mk("a", true, null), NOW).online, false)
  assert.equal(withOnline(mk("a", false, "2026-12-08T11:59:00Z"), NOW).online, false)
})

test("online first, then machines that connected, then never-connected, then by name", () => {
  const list = [mk("zed", false, null), mk("bob", false, "2026-12-01T00:00:00Z"), mk("amy", false, null), mk("cat", true, "2026-12-08T11:59:00Z"), mk("al", false, "2026-12-02T00:00:00Z")]
  assert.deepEqual(sortMachines(list).map((x) => x.name), ["cat", "al", "bob", "amy", "zed"])
  // A stale "online" snapshot drops below the live ones once recomputed.
  const old = [mk("old", true, "2026-12-01T00:00:00Z"), mk("live", true, "2026-12-08T11:58:00Z")]
  assert.deepEqual(derive(old, NOW).map((x) => x.name), ["live", "old"])
})

test("an offline machine says why on its resources line", () => {
  assert.equal(resourcesLine(mk("a", false, null), NOW, false, "Last seen"), "Not connected yet")
  assert.equal(resourcesLine(mk("a", false, null), NOW, true, "آخر ظهور"), "لم يتصل بعد")
  assert.equal(resourcesLine(mk("a", false, "2026-12-06T12:00:00Z"), NOW, false, "Last seen"), "Last seen 2 days ago")
  const r = { ...mk("a", false, "2026-12-06T12:00:00Z"), resources: { ramTotal: 16 * GIB } }
  assert.equal(resourcesLine(r, NOW, false, "Last seen"), "Last seen 2 days ago · 16 GB RAM")
  assert.equal(resourcesLine(mk("a", true, null), NOW, false, "Last seen"), "No readings yet")
  assert.equal(resourcesLine(mk("a", false, null), NOW, false, "Last seen", true), "No readings yet")
})
