// node --test src/components/sales/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { NOTE_MAX, filterMine, mineDefault, mineOwnerId, ownerForLogin, ownerMap, ownersOf, rowCompose, asOfText, barWidth, cleanNote, convLine, groupByStage, hasMetrics, idsOf, interval, money, nameMap, nameOf, pct, rateLine, sentTarget, sortRows, sourceOf, viewOf, viewOfSource } from "./pure.ts"
import type { Company, SalesState, TodayRow } from "./types.ts"

const row = (companyId: string, kind: string, priority: number): TodayRow => ({ kind, companyId, stage: "WARM", whyEn: "", whyAr: "", priority })
const co = (id: string, name: string, stage: string): Company => ({ id, name, stage, ownerId: "", owner: "" })

test("a view is a known name, and a gear source sales-<view> draws it", () => {
  assert.equal(viewOf("wave"), "wave")
  assert.equal(viewOf("bogus"), null)
  assert.equal(viewOf(null), null)
  assert.equal(sourceOf("funnel"), "sales-funnel")
  assert.equal(viewOfSource("sales-wave"), "wave")
  assert.equal(viewOfSource("sales-bogus"), null)
  assert.equal(viewOfSource("crm"), null)
  assert.equal(viewOfSource(null), null)
})

test("rows sort by priority, then kind, then id; the input is untouched", () => {
  const rows = [row("c", "warm", 10), row("b", "stall", 50), row("a", "reply", 50), row("d", "reply", 90)]
  assert.deepEqual(sortRows(rows).map((r) => r.companyId), ["d", "a", "b", "c"])
  assert.equal(rows[0].companyId, "c")
  assert.deepEqual(sortRows([row("z", "reply", 1), row("y", "reply", 1)]).map((r) => r.companyId), ["y", "z"])
})

test("percentages and intervals", () => {
  assert.equal(pct(0.256), "26%")
  assert.equal(pct(0.045), "4.5%")
  assert.equal(pct(0), "0%")
  assert.equal(pct(1), "100%")
  assert.equal(pct(null), "—")
  assert.equal(pct(Number.NaN), "—")
  assert.equal(interval(0.1, 0.5), "10–50%")
  assert.equal(interval(null, 0.5), "—")
  assert.equal(convLine({ rate: 0.25, lo: 0.1, hi: 0.5, n: 8 }, "no sample"), "25% [10–50%] n=8")
  assert.equal(convLine(null, "no sample"), "no sample")
  assert.equal(rateLine(0.2, 0.1, 0.35), "20% [10–35%]")
  assert.equal(rateLine(null, null, null), "—")
})

test("bars: proportional, a small count stays visible, zero stays empty", () => {
  assert.equal(barWidth(50, 100), 50)
  assert.equal(barWidth(1, 3000), 2)
  assert.equal(barWidth(0, 100), 0)
  assert.equal(barWidth(5, 0), 0)
})

test("money and dates", () => {
  assert.equal(money(12000), "12,000")
  assert.equal(money(4200.5), "4,201")
  assert.equal(asOfText("2026-12-02T07:00:00Z"), "2026-12-02 07:00")
  assert.equal(asOfText(null), "—")
  assert.equal(asOfText("yesterday"), "yesterday")
})

test("the pipeline groups by the ladder, unknown stages last, names sorted", () => {
  const groups = groupByStage([co("1", "Beta", "PILOT"), co("2", "Alpha", "PILOT"), co("3", "X", "ZETA"), co("4", "Y", "WARM"), co("5", "W", "ALPHA")])
  assert.deepEqual(groups.map((g) => g.stage), ["WARM", "PILOT", "ALPHA", "ZETA"])
  assert.deepEqual(groups[1].companies.map((c) => c.name), ["Alpha", "Beta"])
})

test("names: resolved from the CRM, the id's start while it has not answered", () => {
  const names = nameMap([co("00000000-aaaa", "Fake School", "WARM")])
  assert.equal(nameOf(names, "00000000-aaaa"), "Fake School")
  assert.equal(nameOf(names, "11111111-bbbb"), "11111111")
})

test("state helpers: ids and metrics presence", () => {
  const state = {
    today: { asOf: null, rows: [row("a", "reply", 1), row("b", "warm", 1)] },
    waves: [{ wave: "w", createdAt: null, lane: "", size: 0, rows: [{ companyId: "b", lane: "", segment: "", variantId: "", sent: false }, { companyId: "c", lane: "", segment: "", variantId: "", sent: false }], approved: null, previews: [] }],
    metrics: { asOf: null, stages: [], velocity: [], variants: [], cash: null, bottlenecks: [], line: null },
  } satisfies SalesState
  assert.deepEqual(idsOf(state).sort(), ["a", "b", "c"])
  assert.equal(hasMetrics(state), false)
})

test("a draft sorts after a stall and before warm", () => {
  const rows = [row("w", "warm", 5), row("d", "draft", 5), row("s", "stall", 5), row("r", "reply", 5)]
  assert.deepEqual(sortRows(rows).map((r) => r.kind), ["reply", "stall", "draft", "warm"])
})

test("a note is trimmed, cut by characters, and blank is none", () => {
  assert.equal(cleanNote("  called  "), "called")
  assert.equal(cleanNote("   "), undefined)
  assert.equal(cleanNote(""), undefined)
  assert.equal(cleanNote("x".repeat(NOTE_MAX + 20))?.length, NOTE_MAX)
  assert.equal([...(cleanNote("س".repeat(NOTE_MAX + 5)) ?? "")].length, NOTE_MAX)
})

test("mark sent exists only after a wave text was opened", () => {
  assert.deepEqual(sentTarget({ withText: true, wave: "w2", touch: 1 }), { wave: "w2", touch: 1 })
  assert.deepEqual(sentTarget({ withText: true, wave: "w2", touch: null }), { wave: "w2", touch: null })
  assert.equal(sentTarget({ withText: false, wave: null, touch: null }), null)
  assert.equal(sentTarget({ withText: true, wave: null, touch: 1 }), null)
})

// --- funding ---

import { DEADLINE_WARN_DAYS, deadlineInfo, fundingSections, isUrgent, openLink, scorecard, sortPrograms } from "./pure.ts"
import type { FundingProgram } from "./types.ts"

const fp = (id: string, o: Partial<FundingProgram> = {}): FundingProgram => ({
  id, name: id, type: "GRANT", status: "ELIGIBLE", rung: null, deadline: null, country: null, amountUsd: null, equity: null, applyUrl: null, programUrl: null, beneficiary: null, inWave: false, variant: null, ...o,
})

test("funding is a Sales view with its own gear source", () => {
  assert.equal(viewOf("funding"), "funding")
  assert.equal(viewOfSource("sales-funding"), "funding")
})

test("programs sort wave first, then deadline ascending with no deadline last", () => {
  const rows = [fp("c"), fp("b", { deadline: "2026-12-20T00:00:00Z" }), fp("a", { deadline: "2026-12-30T00:00:00Z", inWave: true }), fp("d", { deadline: "2026-12-01T00:00:00Z", inWave: true })]
  assert.deepEqual(sortPrograms(rows).map((p) => p.id), ["d", "a", "b", "c"])
  assert.deepEqual(rows.map((p) => p.id), ["c", "b", "a", "d"], "the input is untouched")
})

test("a deadline within 14 days (or already past) is urgent; none is rolling", () => {
  const now = new Date("2026-12-05T10:00:00Z")
  assert.deepEqual(deadlineInfo(null, now), { kind: "rolling", days: null })
  assert.deepEqual(deadlineInfo("garbage", now), { kind: "rolling", days: null })
  assert.equal(deadlineInfo("2026-12-05T23:00:00Z", now).days, 0)
  assert.equal(deadlineInfo("2026-12-19T12:00:00Z", now).kind, "soon")
  assert.equal(deadlineInfo("2026-12-19T12:00:00Z", now).days, DEADLINE_WARN_DAYS)
  assert.equal(deadlineInfo("2026-12-20T12:00:00Z", now).kind, "later")
  assert.equal(deadlineInfo("2026-12-04T12:00:00Z", now).kind, "past")
  assert.equal(isUrgent(deadlineInfo("2026-12-10T00:00:00Z", now)), true)
  assert.equal(isUrgent(deadlineInfo("2027-03-01T00:00:00Z", now)), false)
  assert.equal(isUrgent(deadlineInfo(null, now)), false)
})

test("sections: the wave, then eligible and in-progress, then to review; not-eligible is left out", () => {
  const s = fundingSections([
    fp("w", { inWave: true, status: "SUBMITTED" }),
    fp("e", { status: "ELIGIBLE" }),
    fp("p", { status: "PREPARING" }),
    fp("r", { status: "TO_REVIEW" }),
    fp("n", { status: "NOT_ELIGIBLE" }),
  ])
  assert.deepEqual(s.wave.map((p) => p.id), ["w"])
  assert.deepEqual(s.eligible.map((p) => p.id), ["e", "p"])
  assert.deepEqual(s.review.map((p) => p.id), ["r"])
})

test("the scorecard counts the wave's four statuses (or all programs)", () => {
  const rows = [fp("a", { inWave: true, status: "SUBMITTED" }), fp("b", { status: "SUBMITTED" }), fp("c", { inWave: true, status: "INTERVIEW" }), fp("d", { inWave: true, status: "CLAIMED" }), fp("e", { inWave: true, status: "REJECTED" })]
  assert.deepEqual(scorecard(rows), { submitted: 1, interview: 1, accepted: 0, claimed: 1 })
  assert.equal(scorecard(rows, false).submitted, 2)
})

test("the apply link opens first, then the program page", () => {
  assert.equal(openLink({ applyUrl: "https://a", programUrl: "https://p" }), "https://a")
  assert.equal(openLink({ applyUrl: null, programUrl: "https://p" }), "https://p")
  assert.equal(openLink({ applyUrl: null, programUrl: null }), null)
})

const owned = (id: string, ownerId: string, owner: string): Company => ({ id, name: "n", stage: "WARM", ownerId, owner })

test("owners: mapped by company, listed once each, nameless ones left out", () => {
  const cs = [owned("a", "o1", "Aseel"), owned("b", "o1", "Aseel"), owned("c", "o2", "Moutaz"), owned("d", "", ""), owned("e", "o3", "")]
  assert.deepEqual(Object.keys(ownerMap(cs)).sort(), ["a", "b", "c"])
  assert.deepEqual(ownersOf(cs).map((o) => o.name), ["Aseel", "Moutaz"])
})

test("a login maps to the member it names; none or two matches map to nobody", () => {
  const owners = [{ id: "o1", name: "Aseel" }, { id: "o2", name: "Moutaz" }, { id: "o3", name: "Moed" }]
  assert.equal(ownerForLogin(owners, "aseel")?.id, "o1")
  assert.equal(ownerForLogin(owners, "Moutaz-dev")?.id, "o2")
  assert.equal(ownerForLogin(owners, "nashwa"), null)
  assert.equal(ownerForLogin(owners, "mo"), null, "too short to match")
  assert.equal(ownerForLogin([...owners, { id: "o4", name: "Aseel Two" }], "aseel"), null, "two members start the same: ask")
})

test("mine: the login's member, else the remembered pick while it is still an owner", () => {
  const owners = [{ id: "o1", name: "Aseel" }]
  assert.equal(mineOwnerId(owners, "aseel", "zzz"), "o1")
  assert.equal(mineOwnerId(owners, "nashwa", "o1"), "o1")
  assert.equal(mineOwnerId(owners, "nashwa", "gone"), null)
  assert.equal(mineOwnerId(owners, "nashwa", null), null)
})

test("the Mine filter keeps the owner's rows and hides nothing when no owner is chosen", () => {
  const owners = { a: { id: "o1", name: "Aseel" }, b: { id: "o2", name: "Moutaz" } }
  const rows = [row("a", "reply", 1), row("b", "reply", 1), row("c", "reply", 1)]
  assert.deepEqual(filterMine(rows, owners, "o1").map((r) => r.companyId), ["a"])
  assert.equal(filterMine(rows, owners, null).length, 3)
  assert.equal(filterMine(rows, owners, "o9").length, 0)
})

test("Mine defaults on for a teammate; a saved choice wins", () => {
  assert.equal(mineDefault(true, null), true)
  assert.equal(mineDefault(false, null), false)
  assert.equal(mineDefault(true, "off"), false)
  assert.equal(mineDefault(false, "on"), true)
})

test("a row formula composes the crm record id and nothing else", () => {
  const id = "123e4567-e89b-12d3-a456-426614174000"
  const c = rowCompose("sales.quote.school", id, { en: "Quote", ar: "عرض" })!
  assert.equal(c.formula, "sales.quote.school")
  assert.deepEqual(c.set, { crm: `twenty:company:${id}` })
  assert.equal(rowCompose("sales.quote.school", "../x", { en: "", ar: "" }), null)
})

// --- the board, the jobs and today's wave line ---

import { SYNC_KEY, agoText, asksFirst, boardGroups, canEditPhone, canRun, clockText, guardOf, internationalPhone, jobLine, jobRows, loopVerb, pendingFor, rollbackStage, rowsOfKind, stageOptions, withStage, shortlist, marketOf, openWaves, rowsAtStep, schoolName, sentIn, stepRate, waveNumber } from "./pure.ts"
import type { CrmRecord, CrmStage, JobRequest } from "./types.ts"

const rec = (id: string, name: string, stage: string): CrmRecord => ({ id, name, stage, ownerId: "", owner: "", line: "" })
const stg = (id: string, why: CrmStage["why"] = null): CrmStage => ({ id, inSub: true, why })

test("due is a view and a gear source", () => {
  assert.equal(viewOf("due"), "due")
  assert.equal(viewOfSource("sales-due"), "due")
})

test("a board groups by the server's stage order, drops empty stages and keeps strangers last", () => {
  const g = boardGroups([{ id: "PROSPECT" }, { id: "SHORTLISTED" }, { id: "CONTACTED" }], [rec("3", "b", "CONTACTED"), rec("1", "z", "PROSPECT"), rec("2", "a", "PROSPECT"), rec("9", "x", "ODD")])
  assert.deepEqual(g.map((x) => x.stage), ["PROSPECT", "CONTACTED", "ODD"])
  assert.deepEqual(g[0].records.map((r) => r.name), ["a", "z"])
  assert.deepEqual(boardGroups([], []), [])
})

test("an optimistic move rolls back only while the record is still where the move put it", () => {
  const rs = [rec("1", "a", "PROSPECT"), rec("2", "b", "PROSPECT")]
  const moved = withStage(rs, "1", "WARM")
  assert.equal(moved[0].stage, "WARM")
  assert.equal(rs[0].stage, "PROSPECT", "the input is untouched")
  assert.equal(rollbackStage(moved, "1", "WARM", "PROSPECT")[0].stage, "PROSPECT")
  assert.equal(rollbackStage(withStage(rs, "1", "DEMO"), "1", "WARM", "PROSPECT")[0].stage, "DEMO")
})

test("a guarded stage is the one with a why; the select always holds the record's own stage", () => {
  const stages = [stg("PROSPECT"), stg("SHORTLISTED", { en: "Starts outreach", ar: "x" })]
  assert.equal(guardOf(stages, "SHORTLISTED")?.en, "Starts outreach")
  assert.equal(guardOf(stages, "PROSPECT"), null)
  assert.equal(guardOf(stages, "NOPE"), null)
  assert.deepEqual(stageOptions(stages, "PROSPECT"), ["PROSPECT", "SHORTLISTED"])
  assert.deepEqual(stageOptions(stages, "ODD"), ["ODD", "PROSPECT", "SHORTLISTED"])
})

test("a phone is international and goes out as +digits", () => {
  assert.equal(internationalPhone("+249 91 234 5678"), "+249912345678")
  assert.equal(internationalPhone("00249912345678"), "+249912345678")
  assert.equal(internationalPhone("0912345678"), null)
  assert.equal(internationalPhone("249912345678"), null)
  assert.equal(internationalPhone("+0912345678"), null)
  assert.equal(internationalPhone("+1234567"), null)
  assert.equal(internationalPhone("+1234567890123456"), null)
  assert.equal(internationalPhone("+249abc912345"), null)
  assert.equal(internationalPhone(""), null)
})

test("mkan's deals and payments have no phone edit; everything else has", () => {
  assert.equal(canEditPhone("mkan", "leads"), true)
  assert.equal(canEditPhone("mkan", "deals"), false)
  assert.equal(canEditPhone("mkan", "payments"), false)
  assert.equal(canEditPhone("hogwarts", "payments"), true)
})

const req = (key: string, verb = "run"): JobRequest => ({ id: key, key, verb, by: "ali", at: "t" })
const facts = (key: string, over: Partial<{ paused: boolean; actions: string[] }> = {}) => ({ key, state: "ok", paused: false, lastOk: null, next: null, actions: ["run", "pause", "resume"], ...over })

test("job rows follow the settings, skip Sync, join facts and find pending requests", () => {
  const specs = [{ key: SYNC_KEY, label: { en: "Sync", ar: "م" }, confirm: null }, { key: "a", label: { en: "A", ar: "أ" }, confirm: null }, { key: "b", label: { en: "B", ar: "ب" }, confirm: null }]
  const rows = jobRows(specs, [facts("a")], [req("a")])
  assert.deepEqual(rows.map((r) => r.spec.key), ["a", "b"])
  assert.equal(rows[0].pending?.id, "a")
  assert.equal(rows[1].facts.state, "unknown")
  assert.deepEqual(rows[1].facts.actions, [], "a job the list does not know has nothing to press")
  assert.equal(pendingFor([req("x")], "y"), null)
})

test("the loop switch sends pause while it runs and resume while paused, only when the row allows it", () => {
  assert.equal(loopVerb(facts("a")), "pause")
  assert.equal(loopVerb(facts("a", { paused: true })), "resume")
  assert.equal(loopVerb(facts("a", { actions: ["run"] })), null)
  assert.equal(canRun(facts("a"), null), true)
  assert.equal(canRun(facts("a"), req("a")), false)
  assert.equal(canRun(facts("a", { actions: ["pause"] }), null), false)
})

test("only running a job that has a confirm text asks first", () => {
  const c = { en: "Files an issue", ar: "x" }
  assert.equal(asksFirst("run", c), true)
  assert.equal(asksFirst("pause", c), false)
  assert.equal(asksFirst("resume", c), false)
  assert.equal(asksFirst("run", null), false)
})

test("a job line reads 'ago · next' and leaves out what it does not know", () => {
  const now = Date.parse("2026-12-08T09:00:00Z")
  assert.equal(clockText("2026-12-08T07:00:00Z", now, false, "UTC"), "07:00")
  assert.match(clockText("2026-12-09T07:00:00Z", now, false, "UTC"), /^Wed 07:00$/)
  assert.equal(clockText("nope", now, false), "")
  assert.match(agoText("2026-12-08T07:00:00Z", now, false), /2 hr\. ago|2 hours ago/)
  assert.equal(agoText(null, now, false), "")
  assert.match(jobLine({ lastOk: "2026-12-08T07:00:00Z", next: "2026-12-08T10:00:00Z" }, now, false, "UTC"), /ago · next 10:00$/)
  assert.equal(jobLine({ lastOk: null, next: "2026-12-08T10:00:00Z" }, now, false, "UTC"), "next 10:00")
  assert.equal(jobLine({ lastOk: null, next: null }, now, true), "")
})

const wrow = (companyId: string, sent: boolean) => ({ companyId, lane: "whatsapp", segment: "gulf-B", variantId: "v", sent })
const wave2 = { wave: "w2", createdAt: null, lane: "whatsapp", size: 2, rows: [wrow("a", true), wrow("b", false)], approved: null, previews: [] }

test("a wave stays open until it is approved and every school was sent", () => {
  const yes = { by: "a", at: "t" }
  const done = { ...wave2, wave: "w1", approved: yes, rows: [wrow("a", true)] }
  assert.deepEqual(openWaves([done, wave2, { ...wave2, wave: "w3", approved: yes }]).map((w) => w.wave), ["w2", "w3"])
  assert.equal(sentIn(wave2), 1)
  assert.equal(waveNumber("w2"), "2")
  assert.equal(waveNumber("e2e-1"), "e2e-1")
  assert.equal(marketOf("gulf-B"), "gulf")
})

test("a step's share: measured, or an estimate with ~, or nothing", () => {
  assert.equal(stepRate({ rate: { rate: 0.2, lo: 0.1, hi: 0.4, n: 20 }, expected: 0.068 }), "20%")
  assert.equal(stepRate({ rate: null, expected: 0.068 }), "~6.8%")
  assert.equal(stepRate({ rate: null, expected: null }), "")
})

test("the shortlist folds to three, shows four or fewer whole, and puts the unsent first once approved", () => {
  const r = (id: string, sent = false) => ({ id, sent })
  const ids = (x: { id: string }[]) => x.map((y) => y.id).join("")
  const ten = "abcdefghij".split("").map((id) => r(id))
  assert.deepEqual([ids(shortlist(ten, false, false).shown), shortlist(ten, false, false).hidden], ["abc", 7])
  assert.deepEqual([ids(shortlist(ten, false, true).shown), shortlist(ten, false, true).hidden], ["abcdefghij", 0])
  assert.equal(shortlist(ten.slice(0, 4), false, false).hidden, 0)
  assert.equal(shortlist(ten.slice(0, 5), false, false).hidden, 2)
  const some = [r("a", true), r("b"), r("c", true), r("d"), r("e"), r("f", true)]
  assert.equal(ids(shortlist(some, true, false).shown), "bde", "the next ones to send lead")
  assert.equal(ids(shortlist(some, true, true).shown), "bdeacf")
  assert.equal(ids(shortlist(some, false, true).shown), "abcdef", "before approval the order is the file's")
  assert.deepEqual(shortlist([], true, false), { shown: [], hidden: 0 })
})

test("a step lists its own schools, each once", () => {
  const at = (id: string, stage: string, kind = "warm") => ({ ...row(id, kind, 1), stage })
  const rows = [at("a", "trial"), at("b", "discovery"), at("a", "trial", "stall"), at("c", "late", "payment")]
  assert.deepEqual(rowsAtStep(rows, "trial").map((r) => r.companyId), ["a"])
  assert.deepEqual(rowsAtStep(rows, "talking").map((r) => r.companyId), ["b"])
  assert.deepEqual(rowsAtStep(rows, "ready"), [])
})

test("a website-chat lead never shows the contact it was stored under", () => {
  assert.equal(schoolName("Chatbot · someone@example.com", "Website chat"), "Website chat")
  assert.equal(schoolName("Fake School", "Website chat"), "Fake School")
})

test("the Due tab keeps today's payments only", () => {
  const rows = [row("a", "payment", 1), row("b", "reply", 9), row("c", "payment", 5)]
  assert.deepEqual(rowsOfKind(rows, "payment").map((r) => r.companyId), ["a", "c"])
})
