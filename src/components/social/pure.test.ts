import assert from "node:assert/strict"
import { test } from "node:test"

import {
  addPending, approveFor, briefOk, brandOfSlot, canDraft, channelOf, channelsFor, defaultChannels, draftBodyFromSlot, dropPending, excerpt, groupByWeek, isVideoUrl, labelOf, markOf, mediaSet,
  partialSend, plannedLocal, postProblem, productOf, reachText, reviewFor, scheduleIso, settled, socialViewOfSource, sortDrafts, sortLedger, toggleChannel, toggleMedia, whenText,
} from "./pure.ts"
import type { AnsweredDraft, Slot, SocialConfig } from "./types.ts"
const slot = (o: Partial<Slot>): Slot => ({ key: "balqalam#001", seq: 1, week: 1, slot: 1, date: "2026-10-19", theme: "t", kind: "pain", pillar: "p", feature: "reports", persona: "x", angle: "say it", slotGuide: "g", state: "planned", ...o })
const draft = (o: Partial<AnsweredDraft>): AnsweredDraft => ({ id: "d1", brand: "balqalam", brief: "b", ar: "نص", en: "text", mediaUrls: [], requestedBy: null, turn: 1, instruction: null, createdAt: "2026-12-01T00:00:00Z", answeredAt: null, slot: null, feature: null, ...o })
const config: SocialConfig = {
  products: [{ id: "balqalam", label: { en: "Balqalam", ar: "بالقلم" } }, { id: "kun", label: { en: "Kun", ar: "كن" } }],
  channels: [
    { id: "facebook", label: { en: "Facebook", ar: "فيسبوك" }, wired: true, products: ["balqalam", "kun"] },
    { id: "instagram", label: { en: "Instagram", ar: "إنستغرام" }, wired: true, products: ["balqalam"] },
    { id: "x", label: { en: "X", ar: "إكس" }, wired: false, products: ["balqalam"] },
  ],
}

test("the gear source picks the view", () => {
  assert.equal(socialViewOfSource("social-queue"), "queue")
  assert.equal(socialViewOfSource("social-post"), "post")
  assert.equal(socialViewOfSource("social-calendar"), "calendar")
  assert.equal(socialViewOfSource("social-publish"), null, "the app no longer draws Publish")
  assert.equal(socialViewOfSource("social-nope"), null)
  assert.equal(socialViewOfSource("sales-today"), null)
  assert.equal(socialViewOfSource(null), null)
})

test("the calendar groups by week, in plan order", () => {
  const w = groupByWeek([slot({ key: "b#003", seq: 3, week: 2 }), slot({ key: "b#002", seq: 2, week: 1 }), slot({ key: "b#001", seq: 1, week: 1 })])
  assert.deepEqual(w.map((x) => x.week), [1, 2])
  assert.deepEqual(w[0].slots.map((s) => s.key), ["b#001", "b#002"])
  assert.deepEqual(groupByWeek([]), [])
})

test("a slot files its own request: brand is the product, the angle the brief", () => {
  assert.deepEqual(draftBodyFromSlot(slot({ key: "balqalam#007", angle: " show the report card ", feature: "reports" })), { product: "balqalam", brief: "show the report card", slot: "balqalam#007", feature: "reports" })
  assert.equal("feature" in draftBodyFromSlot(slot({ feature: "" })), false)
  assert.equal(brandOfSlot("kun#012"), "kun")
  assert.equal(canDraft(slot({ state: "planned" })), true)
  assert.equal(canDraft(slot({ state: "published" })), false)
})

test("drafts: newest answer first; the brief has a length; pending is tracked once", () => {
  const s = sortDrafts([draft({ id: "a", answeredAt: "2026-12-01T00:00:00Z" }), draft({ id: "b", answeredAt: "2026-12-03T00:00:00Z" }), draft({ id: "c", answeredAt: null, createdAt: "2026-12-02T00:00:00Z" })])
  assert.deepEqual(s.map((d) => d.id), ["b", "c", "a"])
  assert.equal(briefOk("ab"), false)
  assert.equal(briefOk("abc"), true)
  assert.equal(briefOk("x".repeat(2001)), false)
  assert.equal(settled("pending"), false)
  assert.equal(settled("answered"), true)
  assert.equal(settled(undefined), false)
  const p = { id: "1", product: "p", brief: "b", turn: 1 }
  assert.equal(addPending(addPending([], p), p).length, 1)
  assert.deepEqual(dropPending([p], "1"), [])
})

test("the media set toggles and stops at ten", () => {
  assert.deepEqual(toggleMedia(["a"], "b"), ["a", "b"])
  assert.deepEqual(toggleMedia(["a", "b"], "a"), ["b"])
  const ten = Array.from({ length: 10 }, (_, i) => `u${i}`)
  assert.deepEqual(toggleMedia(ten, "extra"), ten, "the eleventh is refused")
  assert.deepEqual(toggleMedia(ten, "u3").length, 9, "but one can always come off")
  assert.deepEqual(mediaSet(["a", "a", "b"]), ["a", "b"])
  assert.equal(mediaSet(Array.from({ length: 14 }, (_, i) => `u${i}`)).length, 10)
  assert.equal(isVideoUrl("https://c/x.MP4?v=1"), true)
  assert.equal(isVideoUrl("https://c/x.png"), false)
})

test("channels: wired for that product only; one wired channel is preselected", () => {
  assert.deepEqual(channelsFor(config, "balqalam").map((c) => c.id), ["facebook", "instagram"])
  assert.deepEqual(channelsFor(config, "kun").map((c) => c.id), ["facebook"])
  assert.deepEqual(channelsFor(null, "kun"), [])
  assert.deepEqual(defaultChannels(channelsFor(config, "kun")), ["facebook"])
  assert.deepEqual(defaultChannels(channelsFor(config, "balqalam")), [], "two wired: the person picks")
  assert.deepEqual(toggleChannel(["facebook"], "instagram"), ["facebook", "instagram"])
  assert.deepEqual(toggleChannel(["facebook"], "facebook"), [])
  assert.equal(labelOf(config.products, "kun", true), "كن")
  assert.equal(labelOf(config.products, "new", false), "new")
})

test("a brand's mark: the Page's avatar, else the logo (inverted only a bare logo that asks for it); absent fields are fine", () => {
  assert.deepEqual(markOf(null), { src: null, invert: false, name: null })
  assert.deepEqual(markOf({ id: "k", label: { en: "K", ar: "ك" } }), { src: null, invert: false, name: null })
  assert.deepEqual(markOf({ id: "k", label: { en: "K", ar: "ك" }, logo: "l.svg", logoInvertsOnDark: true }), { src: "l.svg", invert: true, name: null })
  assert.deepEqual(markOf({ id: "k", label: { en: "K", ar: "ك" }, logo: "l.svg", avatar: "a.png", logoInvertsOnDark: true, pageName: "Kun page" }), { src: "a.png", invert: false, name: "Kun page" })
})

test("a waiting post says what is missing and builds kun's bodies", () => {
  assert.equal(postProblem("hi", ["facebook"]), null)
  assert.equal(postProblem("  ", ["facebook"]), "text")
  assert.equal(postProblem("hi", []), "channels")
  assert.equal(postProblem("x".repeat(4001), ["facebook"]), "long")
  const item = { id: "d1", brand: "balqalam", mediaUrls: ["https://c/a.png"] }
  assert.deepEqual(approveFor(item, " hi ", ["facebook"]), { product: "balqalam", text: "hi", channels: ["facebook"], mediaUrls: ["https://c/a.png"], draftId: "d1", mode: "now" })
  const timed = approveFor(item, "نص", ["facebook"], "2026-12-08T09:00:00.000Z", [])
  assert.deepEqual(timed, { product: "balqalam", text: "نص", channels: ["facebook"], scheduledFor: "2026-12-08T09:00:00.000Z", draftId: "d1", mode: "schedule" })
  assert.deepEqual(reviewFor(item, " hi ", ["facebook"]), { product: "balqalam", text: "hi", channels: ["facebook"], mediaUrls: ["https://c/a.png"] })
  assert.equal("draftId" in reviewFor(item, "hi", ["facebook"]), false)
})

test("a schedule time is an ISO instant in the future", () => {
  const now = new Date("2026-12-05T10:00:00Z").getTime()
  assert.equal(scheduleIso("", now), null)
  assert.equal(scheduleIso("nope", now), null)
  assert.equal(scheduleIso("2020-01-01T09:00", now), null, "the past")
  const iso = scheduleIso("2030-01-01T09:00", now)
  assert.ok(iso && iso.endsWith("Z") && new Date(iso).getTime() > now)
})

test("the ledger is newest first and a row with no date last", () => {
  const r = (id: string, when: string | null) => ({ id, brand: "b", channel: "c", text: "t", status: "published", when, reach: null })
  assert.deepEqual(sortLedger([r("a", null), r("b", "2026-12-01T00:00:00Z"), r("c", "2026-12-03T00:00:00Z")]).map((x) => x.id), ["c", "b", "a"])
})

test("text helpers: excerpt, dates, reach", () => {
  assert.equal(excerpt("a  b\nc", 80), "a b c")
  assert.equal(excerpt("x".repeat(100), 10), `${"x".repeat(10)}…`)
  assert.equal(whenText(null, false), "—")
  assert.equal(whenText("garbage", true), "—")
  assert.notEqual(whenText("2026-12-08T09:30:00Z", false), "—")
  assert.equal(reachText(null), "—")
  assert.equal(reachText(undefined), "—")
  assert.equal(reachText(""), "—")
  assert.equal(reachText("—"), "—")
  assert.equal(reachText("120 / 340"), "120 / 340")
})

const held = { product: "balqalam", text: "نص", channels: ["facebook"], media: ["https://c/a.png"], draftId: "d1", when: "" }
const avail = channelsFor(config, "kun")

test("only a send that landed somewhere and failed elsewhere is partial", () => {
  assert.equal(partialSend([{ ok: true }, { ok: false }]), true)
  assert.equal(partialSend([{ ok: true }, { ok: true }]), false)
  assert.equal(partialSend([{ ok: false }, { ok: false }]), false)
  assert.equal(partialSend([]), false)
})

test("a planned draft fills the time box, and one that has passed does not", () => {
  const at = new Date(Date.now() + 86_400_000)
  at.setSeconds(0, 0)
  assert.equal(scheduleIso(plannedLocal(at.toISOString())), at.toISOString(), "the box gives back the same instant in any clock")
  assert.equal(plannedLocal("2020-01-01T00:00:00Z"), "")
  assert.equal(plannedLocal("nonsense"), "")
  const s = sortDrafts([draft({ id: "new", answeredAt: "2026-12-08T00:00:00Z" }), draft({ id: "later", plannedFor: "2026-12-20T18:30:00Z" }), draft({ id: "soon", plannedFor: "2026-12-09T18:30:00Z" })])
  assert.deepEqual(s.map((d) => d.id), ["soon", "later", "new"])
})

test("the menu's display values find kun's lowercase ids", () => {
  const config = { products: [{ id: "balqalam" }], channels: [{ id: "facebook", label: { en: "Facebook", ar: "فيسبوك" }, wired: true, products: ["balqalam"] }] } as unknown as SocialConfig
  assert.equal(productOf(config, "Balqalam")?.id, "balqalam")
  assert.equal(channelOf(config, "Facebook")?.id, "facebook")
  assert.equal(channelOf(config, "X"), null)
})
