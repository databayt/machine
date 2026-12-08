import assert from "node:assert/strict"
import { test } from "node:test"

import {
  addPending, approveBody, briefOk, clearedComposer, composerFromSlotDraft, partialSend, withProduct, withText, brandOfSlot, canDraft, channelsFor, composerFromDraft, composerProblem, dropPending, excerpt, formFromSlot, groupByWeek, isVideoUrl, keepChannels, labelOf, mediaSet,
  plannedLocal, postBody, reachText, scheduleIso, settled, socialViewOfSource, sortDrafts, sortLedger, sortQueue, toggleChannel, toggleMedia, whenText,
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
  assert.equal(socialViewOfSource("social-publish"), "publish")
  assert.equal(socialViewOfSource("social-calendar"), "calendar")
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

test("a slot fills the draft form: brand is the product, the angle the brief", () => {
  const f = formFromSlot(slot({ key: "balqalam#007", angle: "show the report card", feature: "reports" }))
  assert.deepEqual(f, { product: "balqalam", brief: "show the report card", slot: "balqalam#007", feature: "reports" })
  assert.equal(formFromSlot(slot({ feature: "" })).feature, null)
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

test("channels: wired for that product only; a product change keeps what still applies", () => {
  assert.deepEqual(channelsFor(config, "balqalam").map((c) => c.id), ["facebook", "instagram"])
  assert.deepEqual(channelsFor(config, "kun").map((c) => c.id), ["facebook"])
  assert.deepEqual(channelsFor(null, "kun"), [])
  assert.deepEqual(keepChannels(["instagram", "facebook"], channelsFor(config, "kun")), ["facebook"])
  assert.deepEqual(toggleChannel(["facebook"], "instagram"), ["facebook", "instagram"])
  assert.deepEqual(toggleChannel(["facebook"], "facebook"), [])
  assert.equal(labelOf(config.products, "kun", true), "كن")
  assert.equal(labelOf(config.products, "new", false), "new")
})

test("Use moves the chosen copy and the media into the composer", () => {
  const c = { product: "kun", text: "", channels: ["facebook"], media: [], draftId: null, when: "" }
  const d = draft({ brand: "balqalam", mediaUrls: ["https://c/a.png", "https://c/a.png"] })
  const ar = composerFromDraft(c, d, "ar", ["balqalam", "kun"])
  assert.deepEqual(ar, { product: "balqalam", text: "نص", channels: [], media: ["https://c/a.png"], draftId: "d1", when: "" })
  assert.equal(composerFromDraft(c, d, "en", ["balqalam"]).text, "text")
  const other = composerFromDraft(c, draft({ brand: "unknown" }), "en", ["kun"])
  assert.deepEqual([other.product, other.channels], ["kun", ["facebook"]], "an unknown brand keeps the product and its channels")
})

test("the composer says what is missing and builds kun's body", () => {
  const ok = { product: "balqalam", text: "  hello ", channels: ["facebook"], media: ["https://c/a.png"], draftId: null, when: "" }
  assert.equal(composerProblem(ok), null)
  assert.equal(composerProblem({ ...ok, text: "  " }), "text")
  assert.equal(composerProblem({ ...ok, channels: [] }), "channels")
  assert.equal(composerProblem({ ...ok, text: "x".repeat(4001) }), "long")
  assert.deepEqual(postBody(ok), { product: "balqalam", text: "hello", channels: ["facebook"], mediaUrls: ["https://c/a.png"] })
  assert.deepEqual(postBody({ ...ok, media: [] }, "2026-12-08T09:00:00.000Z"), { product: "balqalam", text: "hello", channels: ["facebook"], scheduledFor: "2026-12-08T09:00:00.000Z" })
})

test("a schedule time is an ISO instant in the future", () => {
  const now = new Date("2026-12-05T10:00:00Z").getTime()
  assert.equal(scheduleIso("", now), null)
  assert.equal(scheduleIso("nope", now), null)
  assert.equal(scheduleIso("2020-01-01T09:00", now), null, "the past")
  const iso = scheduleIso("2030-01-01T09:00", now)
  assert.ok(iso && iso.endsWith("Z") && new Date(iso).getTime() > now)
})

test("the queue lists scheduled soonest first, then published newest first", () => {
  const v = (id: string, kind: "scheduled" | "published", when: string) => ({ id, kind, brand: "b", channel: "facebook", text: "t", mediaUrls: [], when })
  const s = sortQueue([v("p1", "published", "2026-12-01T00:00:00Z"), v("s2", "scheduled", "2026-12-09T00:00:00Z"), v("p2", "published", "2026-12-04T00:00:00Z"), v("s1", "scheduled", "2026-12-08T00:00:00Z")])
  assert.deepEqual(s.map((x) => x.id), ["s1", "s2", "p2", "p1"])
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

test("the composer holds a draft's id until the product changes, the text empties or it is cleared", () => {
  assert.equal(composerFromDraft({ ...held, draftId: null }, draft({ id: "d9" }), "en", ["balqalam"]).draftId, "d9")
  assert.equal(withText(held, "edited").draftId, "d1", "editing keeps the claim")
  assert.equal(withText(held, "").draftId, null, "emptying the text lets go")
  assert.equal(withText({ ...held, draftId: null }, "typed").draftId, null)
  assert.equal(withProduct(held, "balqalam", avail).draftId, "d1", "the same product keeps it")
  assert.equal(withProduct(held, "kun", avail).draftId, null, "another product lets go")
  assert.deepEqual(withProduct(held, "kun", avail).channels, ["facebook"])
  assert.equal(withProduct(withProduct(held, "kun", avail), "balqalam", avail).text, "", "away and back never leaves a draft's text to send unclaimed")
  assert.equal(withProduct({ ...held, draftId: null, text: "typed" }, "kun", avail).text, "typed", "typed text stays")
  assert.deepEqual(clearedComposer(held), { product: "balqalam", text: "", channels: ["facebook"], media: [], draftId: null, when: "" })
})

test("approveBody is the post plus the draft and the mode", () => {
  assert.deepEqual(approveBody({ ...held, text: " hi " }), { product: "balqalam", text: "hi", channels: ["facebook"], mediaUrls: ["https://c/a.png"], draftId: "d1", mode: "now" })
  const timed = approveBody({ ...held, media: [] }, "2026-12-08T09:00:00.000Z")
  assert.deepEqual(timed, { product: "balqalam", text: "نص", channels: ["facebook"], scheduledFor: "2026-12-08T09:00:00.000Z", draftId: "d1", mode: "schedule" })
  assert.equal("draftId" in postBody(held), false, "plain publish never carries a draft")
})

test("a drafted slot's Publish fills the composer: brand from the key, Arabic first, else English", () => {
  const base = { product: "kun", text: "", channels: ["facebook"], media: [], draftId: null, when: "" }
  const ar = composerFromSlotDraft(base, "balqalam#004", { id: "d4", ar: "نص", en: "text", mediaUrls: ["https://c/a.png"] }, ["balqalam", "kun"])
  assert.deepEqual(ar, { product: "balqalam", text: "نص", channels: [], media: ["https://c/a.png"], draftId: "d4", when: "" })
  assert.equal(composerFromSlotDraft(base, "balqalam#004", { id: "d4", ar: "  ", en: "text" }, ["balqalam"]).text, "text")
  const same = composerFromSlotDraft(base, "kun#001", { id: "d5", en: "text" }, ["kun"])
  assert.deepEqual([same.product, same.channels, same.media], ["kun", ["facebook"], []])
  assert.equal(composerFromSlotDraft(base, "zzz#001", { id: "d6", en: "t" }, ["kun"]).product, "kun")
})

test("only a send that landed somewhere and failed elsewhere is partial", () => {
  assert.equal(partialSend([{ ok: true }, { ok: false }]), true)
  assert.equal(partialSend([{ ok: true }, { ok: true }]), false)
  assert.equal(partialSend([{ ok: false }, { ok: false }]), false)
  assert.equal(partialSend([]), false)
})

test("a planned draft fills the schedule box, and one that has passed does not", () => {
  const at = new Date(Date.now() + 86_400_000)
  at.setSeconds(0, 0)
  const c = { product: "balqalam", text: "", channels: ["facebook"], media: [], draftId: null, when: "" }
  const used = composerFromDraft(c, draft({ plannedFor: at.toISOString() }), "ar", ["balqalam"])
  assert.equal(scheduleIso(used.when), at.toISOString(), "the box gives back the same instant in any clock")
  assert.equal(composerFromSlotDraft(c, "balqalam#dabc123", { id: "d", ar: "x", plannedFor: at.toISOString() }, ["balqalam"]).when, used.when)
  assert.equal(composerFromDraft(used, draft({}), "ar", ["balqalam"]).when, "", "the next draft does not inherit it")
  assert.equal(clearedComposer(used).when, "")
  assert.equal(plannedLocal("2020-01-01T00:00:00Z"), "")
  assert.equal(plannedLocal("nonsense"), "")
  const s = sortDrafts([draft({ id: "new", answeredAt: "2026-12-08T00:00:00Z" }), draft({ id: "later", plannedFor: "2026-12-20T18:30:00Z" }), draft({ id: "soon", plannedFor: "2026-12-09T18:30:00Z" })])
  assert.deepEqual(s.map((d) => d.id), ["soon", "later", "new"])
})
