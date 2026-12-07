// node --test src/components/support/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { THRESHOLDS, deskNotice, noticeText, canClose, cleanSlug, deriveKeywords, diagnosePrompt, gateChecks, isClosed, minutes, parseOutcome, toMark, validId, weeksNewestFirst, ago, atRiskCases, bySla, canRetire, counts, doorLabel, planLine, verdictLabel, jobTone, mediaSummary, openCases, percent, slaClock, slaOf, span, stageRow, viewOf, waitingCases } from "./pure.ts"
import type { Case, Groups, JobRun, SupportState } from "./types.ts"

const NOW = Date.parse("2026-11-29T18:00:00Z")
const at = (h: number) => new Date(NOW + h * 3_600_000).toISOString()
const c = (id: string, over: Partial<Case> = {}): Case => ({
  id, school: "alabidae", issue: null, url: null, title: id, topic: "login", stage: "triage", lane: "script", tier: 1,
  openedAt: null, slaDueAt: at(5), waitingOn: "agent", draftPath: null, updatedAt: null, sendRequested: false, closedBy: null, quality: null, door: null, senderRole: null, inboxId: null, media: null, readAt: null, readBlocked: false, kind: null, formulaBlocked: false, planId: null, ...over,
})

test("open and waiting: done cases leave both, waiting means a human", () => {
  const cases = [c("a"), c("b", { waitingOn: "human" }), c("d", { stage: "done", waitingOn: "human" })]
  assert.deepEqual(openCases(cases).map((x) => x.id), ["a", "b"])
  assert.deepEqual(waitingCases(cases).map((x) => x.id), ["b"])
})

test("the tightest deadline comes first, no deadline last, ties by id", () => {
  const list = [c("z", { slaDueAt: null }), c("m", { slaDueAt: at(3) }), c("k", { slaDueAt: at(3) }), c("p", { slaDueAt: at(-1) })]
  assert.deepEqual([...list].sort(bySla).map((x) => x.id), ["p", "k", "m", "z"])
})

test("SLA: overdue and at risk, with a two-hour window", () => {
  assert.deepEqual(slaOf(c("a", { slaDueAt: at(5) }), NOW), { minutes: 300, overdue: false, atRisk: false })
  assert.deepEqual(slaOf(c("a", { slaDueAt: at(2) }), NOW), { minutes: 120, overdue: false, atRisk: true })
  assert.deepEqual(slaOf(c("a", { slaDueAt: at(-3) }), NOW), { minutes: -180, overdue: true, atRisk: true })
  assert.deepEqual(slaOf(c("a", { slaDueAt: null }), NOW), { minutes: null, overdue: false, atRisk: false })
  assert.equal(slaOf(c("a", { slaDueAt: "garbage" }), NOW).minutes, null)
  assert.deepEqual(atRiskCases([c("a"), c("b", { slaDueAt: at(1) }), c("d", { slaDueAt: at(-1), stage: "done" })], NOW).map((x) => x.id), ["b"])
})

test("spans in English", () => {
  assert.equal(span(5, false), "5 min")
  assert.equal(span(-90, false), "2 h")
  assert.equal(span(60 * 47, false), "47 h")
  assert.equal(span(60 * 72, false), "3 d")
})

test("spans in Arabic use the dual and the plural", () => {
  assert.equal(span(1, true), "دقيقة")
  assert.equal(span(2, true), "دقيقتان")
  assert.equal(span(5, true), "5 دقائق")
  assert.equal(span(120, true), "ساعتان")
  assert.equal(span(60 * 11, true), "11 ساعة")
  assert.equal(span(60 * 24 * 3, true), "3 أيام")
})

test("the SLA clock reads in both languages", () => {
  const due = slaOf(c("a", { slaDueAt: at(3) }), NOW)
  assert.equal(slaClock(due, false), "due in 3 h")
  assert.equal(slaClock(due, true), "متبقٍ 3 ساعات")
  const late = slaOf(c("a", { slaDueAt: at(-2) }), NOW)
  assert.equal(slaClock(late, false), "overdue by 2 h")
  assert.equal(slaClock(late, true), "متأخر ساعتان")
  assert.equal(slaClock(slaOf(c("a", { slaDueAt: null }), NOW), false), "no deadline")
})

test("ago", () => {
  assert.equal(ago(at(-0.1), NOW, false), "6 min ago")
  assert.equal(ago(at(-0.1), NOW, true), "منذ 6 دقائق")
  assert.equal(ago(new Date(NOW).toISOString(), NOW, false), "just now")
  assert.equal(ago(null, NOW, false), "—")
  assert.equal(ago("nope", NOW, true), "—")
})

test("a view in the address is one of the five or nothing", () => {
  assert.equal(viewOf("waiting"), "waiting")
  assert.equal(viewOf("../x"), null)
  assert.equal(viewOf(null), null)
})

test("the bench: a stage with no row still shows, ", () => {
  const bench = { updated: null, stages: [{ stage: "draft", holder: "claude", pinned: null, livePass: 0.9, lanes: [{ lane: "haiku", score: 71, n: 3 }, { lane: "claude", score: 94, n: 9 }] }] }
  assert.equal(stageRow(bench, "draft").holder, "claude")
  assert.deepEqual(stageRow(bench, "fix"), { stage: "fix", holder: "", pinned: null, livePass: null, lanes: [] })
  assert.equal(percent(0.923), "92%")
  assert.equal(percent(null), "—")
})

test("job tone: a person-needed job is red, none is never run", () => {
  const run = (over: Partial<JobRun>): JobRun => ({ job: "sla", status: "ok", ts: null, started: null, summary: "", needsHuman: false, ...over })
  assert.equal(jobTone(run({})), "ok")
  assert.equal(jobTone(run({ status: "none" })), "none")
  assert.equal(jobTone(run({ status: "fail" })), "fail")
  assert.equal(jobTone(run({ needsHuman: true })), "fail")
  assert.equal(jobTone(run({ status: "running" })), "run")
})

test("retire is offered until an entry is retired; the home counts", () => {
  assert.equal(canRetire({ id: "k", symptom: "", guideSlug: "", status: "live", createdAt: null }), true)
  assert.equal(canRetire({ id: "k", symptom: "", guideSlug: "", status: "retired", createdAt: null }), false)
  const state = {
    cases: { updated: null, cases: [c("a"), c("b", { waitingOn: "human", slaDueAt: at(1) }), c("d", { stage: "done" })] },
    bench: { updated: null, stages: [] }, kb: { date: null, entries: [{ id: "k", symptom: "", guideSlug: "", status: "live", createdAt: null }] }, runs: [], health: { whatsapp: null, inbox: null }, groups: { enabled: false, available: false, status: "unknown", lastReadAt: null },
  } satisfies SupportState
  assert.deepEqual(counts(state, NOW), { open: 2, waiting: 1, atRisk: 1, kb: 1 })
})

test("the trial view is a view of the place", () => {
  assert.equal(viewOf("trial"), "trial")
})

test("closed cases can be marked, open ones can be closed", () => {
  const cases = [
    c("a"),
    c("b", { closedBy: "ali", updatedAt: at(-2) }),
    c("d", { stage: "done", updatedAt: at(-1) }),
    c("e", { closedBy: "abdout", quality: "up" }),
  ]
  assert.deepEqual(cases.map(isClosed), [false, true, true, true])
  assert.deepEqual(cases.map(canClose), [true, false, false, false])
  assert.deepEqual(toMark(cases).map((x) => x.id), ["d", "b"], "unmarked closed cases, newest first")
})

test("the diagnose prompt is the fixed school-support line", () => {
  assert.equal(
    diagnosePrompt({ id: "alabidae-20261129-001", school: "alabidae" }),
    "school-support alabidae case alabidae-20261129-001: read the case, diagnose read-only, draft the reply. Never send, never write prod.",
  )
  assert.match(diagnosePrompt({ id: "x", school: "bad school; rm" }), /^school-support alabidae case x:/)
})

test("ids follow the Rust rule", () => {
  for (const ok of ["alabidae-20261129-001", "kb_7", "a.b"]) assert.ok(validId(ok), ok)
  for (const bad of ["", "-x", ".x", "a b", "a/b", "a..b", "ا", "x".repeat(81), "--apply"]) assert.ok(!validId(bad), bad)
  assert.equal(cleanSlug(" get-started "), "get-started")
  assert.equal(cleanSlug("free text"), null)
  assert.equal(cleanSlug(""), null)
})

test("the loop's result line, read tolerantly", () => {
  assert.deepEqual(parseOutcome('noise\n{"ok":true,"caseId":"a","closedBy":"ali","posted":false}'), { ok: true, posted: false, detail: "" })
  assert.deepEqual(parseOutcome('{"ok":true,"posted":true}'), { ok: true, posted: true, detail: "" })
  assert.deepEqual(parseOutcome('{"ok":false,"error":"scrub refused","hits":["phone","email"]}'), { ok: false, posted: false, detail: "scrub refused · phone · email" })
  assert.deepEqual(parseOutcome('{"ok":false,"hits":[{"kind":"phone"}]}'), { ok: false, posted: false, detail: '{"kind":"phone"}' })
  assert.deepEqual(parseOutcome("not json at all"), { ok: false, posted: false, detail: "not json at all" })
  assert.equal(parseOutcome("{broken").ok, false)
})

test("keywords come from the symptom's words", () => {
  assert.deepEqual(deriveKeywords("Teacher cannot sign in on the app"), ["teacher", "cannot", "sign"])
  assert.deepEqual(deriveKeywords("المعلم لا يستطيع الدخول"), ["المعلم", "يستطيع", "الدخول"])
  assert.equal(deriveKeywords("a b c").length, 0)
  assert.equal(deriveKeywords("one two three four five six seven eight nine").length, 6)
})

test("the gate: four thresholds, unknown is neither pass nor fail", () => {
  const g = { closedShare: 0.7, qualityShare: 0.9, privacyIncidents: 0, medianFirstReplyMin: 14.9, pass: true, reasons: [] }
  assert.deepEqual(gateChecks(g).map((x) => x.pass), [true, true, true, true])
  const bad = { ...g, closedShare: 0.69, qualityShare: 0.89, privacyIncidents: 1, medianFirstReplyMin: 15 }
  assert.deepEqual(gateChecks(bad).map((x) => x.pass), [false, false, false, false])
  const unknown = { ...g, qualityShare: null, medianFirstReplyMin: null }
  assert.deepEqual(gateChecks(unknown).map((x) => x.pass), [true, null, true, null])
  assert.deepEqual(THRESHOLDS, { closedShare: 0.7, qualityShare: 0.9, privacyIncidents: 0, medianFirstReplyMin: 15 })
})

test("weeks list newest first and times read as spans", () => {
  const w = (week: string) => ({ week, cases: 0, closedAli: 0, closedAliAgent: 0, escalated: 0, open: 0, medianFirstReplyMin: null, p90FirstReplyMin: null, medianCloseMin: null, qualityUp: 0, qualityDown: 0, privacyBlocks: 0 })
  const s = { updated: null, baseline: { medianFirstReplyMin: 49, p90FirstReplyMin: null }, weeks: [w("2026-11-16"), w("2026-11-30"), w("2026-11-23")], gate: null }
  assert.deepEqual(weeksNewestFirst(s).map((x) => x.week), ["2026-11-30", "2026-11-23", "2026-11-16"])
  assert.equal(minutes(null, false), "—")
  assert.equal(minutes(49, false), "49 min")
  assert.equal(minutes(125, false), "2 h")
})

test("the door reads in the reader's language; no or unknown door has no label", () => {
  assert.equal(doorLabel("en", "report"), "Report")
  assert.equal(doorLabel("ar", "report"), "بلاغ")
  assert.equal(doorLabel("ar", "chatbot"), "المساعد")
  assert.equal(doorLabel("en", "whatsapp"), "WhatsApp")
  assert.equal(doorLabel("ar", "whatsapp"), "واتساب")
  assert.equal(doorLabel("en", null), null)
  assert.equal(doorLabel("en", undefined), null)
  assert.equal(doorLabel("en", "carrier-pigeon"), null)
})

test("media summary lists only the kinds that came, in a fixed order", () => {
  assert.deepEqual(mediaSummary({ image: 1, video: 0, audio: 2, file: 0 }), [{ kind: "audio", n: 2 }, { kind: "image", n: 1 }])
  assert.deepEqual(mediaSummary({ image: 0, video: 0, audio: 0, file: 0 }), [])
  assert.deepEqual(mediaSummary(null), [])
  assert.deepEqual(mediaSummary(undefined), [])
})

test("verdictLabel names the classifier's verdict in both languages", () => {
  assert.equal(verdictLabel("en", "guide"), "Guide")
  assert.equal(verdictLabel("ar", "guide"), "دليل")
  assert.equal(verdictLabel("en", "change"), "Code change")
  assert.equal(verdictLabel("ar", "change"), "تعديل برمجي")
  assert.equal(verdictLabel("en", "both"), "Guide + change")
  assert.equal(verdictLabel("ar", "both"), "دليل + تعديل")
  assert.equal(verdictLabel("en", null), null)
  assert.equal(verdictLabel("en", undefined), null)
  assert.equal(verdictLabel("en", "wizard"), null)
  assert.equal(planLine("en", "p-9"), "Plan p-9 — waiting for approval")
})

const groups = (over: Partial<Groups> = {}): Groups => ({ enabled: true, available: true, status: "ok", lastReadAt: null, ...over })

test("the desk says something only when reading needs a person", () => {
  assert.equal(deskNotice(groups()), null, "healthy shows nothing")
  assert.equal(deskNotice(groups({ status: "unknown" })), null)
  assert.equal(deskNotice(groups({ status: "off", enabled: false })), null, "off is a choice, not a fault")
  assert.deepEqual(deskNotice(groups({ status: "no-access" })), { kind: "no-access" })
  assert.deepEqual(deskNotice(groups({ status: "stale", lastReadAt: "2026-11-29T17:00:00Z" })), { kind: "stale", lastReadAt: "2026-11-29T17:00:00Z" })
  assert.deepEqual(deskNotice(groups({ status: "error" })), { kind: "error", lastReadAt: null })
  assert.equal(deskNotice(groups({ status: "no-access", available: false })), null, "a computer that cannot read has nothing to fix")
  assert.equal(deskNotice(groups({ status: "stale", enabled: false })), null, "reading is switched off")
})

test("the notice is a plain sentence in both languages, with the last good read when there is one", () => {
  const no = { kind: "no-access" } as const
  assert.match(noticeText(no, "en", NOW), /Full Disk Access/)
  assert.match(noticeText(no, "en", NOW), /reopen Kun/)
  assert.match(noticeText(no, "ar", NOW), /الوصول الكامل إلى القرص/)
  assert.match(noticeText(no, "ar", NOW), /أعد فتح كن/)
  const stale = { kind: "stale", lastReadAt: "2026-11-29T16:00:00Z" } as const
  assert.equal(noticeText(stale, "en", NOW), "The school groups were last read 2 h ago.")
  assert.match(noticeText(stale, "ar", NOW), /منذ ساعتان/)
  assert.match(noticeText({ kind: "error", lastReadAt: "2026-11-29T17:30:00Z" }, "en", NOW), /Last good read: 30 min ago/)
  assert.equal(noticeText({ kind: "error", lastReadAt: null }, "en", NOW), "Reading the school groups failed.")
  assert.equal(noticeText({ kind: "stale", lastReadAt: null }, "en", NOW), "The school groups are not being read.")
  assert.ok(!noticeText(stale, "en", NOW).includes("{time}"))
})
