// node --test src/components/support/view.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { noticeText, canClose, cleanSlug, diagnosePrompt, isClosed, minutes, validId, ago, atRiskCases, bySla, canRetire, counts, doorLabel, planLine, verdictLabel, mediaSummary, openCases, percent, slaClock, slaOf, span, stageRow, viewOf, helpViewOf, waitingCases, supportViewOfSource, SUPPORT_SOURCES } from "./view.ts"
import { APPROVAL_MS, IN_FLIGHT_MS, canSendHere, errorWord, fixCountsLine, fixRefusalText, fixSentence, isInAppDoor, sendErrorText, sendOf, sendPhase, sendReasonText } from "./view.ts"
import { DONE_SHOWN, QUEUES, attachLabel, autoState, queueColumns, queueOf, queueTotal, stationMs } from "./view.ts"
import { copy } from "./config.ts"
import type { Case, FixView, SendMeta, SupportState } from "./types.ts"

const NOW = Date.parse("2026-11-29T18:00:00Z")
const at = (h: number) => new Date(NOW + h * 3_600_000).toISOString()
const c = (id: string, over: Partial<Case> = {}): Case => ({
  id, school: "alabidae", issue: null, url: null, title: id, topic: "login", stage: "triage", lane: "script", tier: 1,
  openedAt: null, slaDueAt: at(5), waitingOn: "agent", draftPath: null, updatedAt: null, sendRequested: false, closedBy: null, quality: null, door: null, senderRole: null, inboxId: null, media: null, readAt: null, readBlocked: false, kind: null, formulaBlocked: false, planId: null, queue: "new", waitReason: null, brainAt: null, playbook: null, confidence: null, ...over,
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

test("retire is offered until an entry is retired; the home counts", () => {
  assert.equal(canRetire({ id: "k", symptom: "", guideSlug: "", status: "live", createdAt: null }), true)
  assert.equal(canRetire({ id: "k", symptom: "", guideSlug: "", status: "retired", createdAt: null }), false)
  const state = {
    cases: { updated: null, cases: [c("a"), c("b", { waitingOn: "human", slaDueAt: at(1) }), c("d", { stage: "done" })] }, toMark: [],
    bench: { updated: null, stages: [] }, kb: { date: null, entries: [{ id: "k", symptom: "", guideSlug: "", status: "live", createdAt: null }] }, runs: [], health: { whatsapp: null, inbox: null }, groups: { enabled: false, available: false, status: "unknown", lastReadAt: null, notice: null }, sends: [],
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

test("times read as spans", () => {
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

test("the notice is a plain sentence in both languages, with the last good read when there is one", () => {
  assert.match(noticeText("no-access", null, "en", NOW), /Full Disk Access/)
  assert.match(noticeText("no-access", null, "en", NOW), /reopen Kun/)
  assert.match(noticeText("no-access", null, "ar", NOW), /الوصول الكامل إلى القرص/)
  assert.match(noticeText("no-access", null, "ar", NOW), /أعد فتح كن/)
  const stale = "2026-11-29T16:00:00Z"
  assert.equal(noticeText("stale", stale, "en", NOW), "The school groups were last read 2 h ago.")
  assert.match(noticeText("stale", stale, "ar", NOW), /منذ ساعتان/)
  assert.match(noticeText("error", "2026-11-29T17:30:00Z", "en", NOW), /Last good read: 30 min ago/)
  assert.equal(noticeText("error", null, "en", NOW), "Reading the school groups failed.")
  assert.equal(noticeText("stale", null, "en", NOW), "The school groups are not being read.")
  assert.ok(!noticeText("stale", stale, "en", NOW).includes("{time}"))
})

// ---- send ----

const meta = (over: Partial<SendMeta> = {}): SendMeta => ({ caseId: "a", approved: false, approvedAt: null, unknown: null, unknownAt: null, ...over })

test("a case with no send state, or an approval within two hours, or a fresh send in flight", () => {
  assert.equal(sendPhase(null, NOW), "idle")
  assert.equal(sendPhase(meta(), NOW), "idle")
  assert.equal(sendPhase(meta({ approved: true, approvedAt: at(-1) }), NOW), "approved")
  assert.equal(sendPhase(meta({ approved: true, approvedAt: null }), NOW), "approved", "an approval with no time still counts until the loop drops it")
  assert.equal(sendPhase(meta({ approved: true, approvedAt: new Date(NOW - APPROVAL_MS - 1000).toISOString() }), NOW), "idle", "after two hours it is back to a person")
  assert.equal(sendPhase(meta({ approved: true, approvedAt: at(-1), unknown: "in-flight", unknownAt: new Date(NOW - 30_000).toISOString() }), NOW), "sending")
})

test("in flight is not unknown until it is old; any other reason is unknown at once", () => {
  const old = new Date(NOW - IN_FLIGHT_MS - 1000).toISOString()
  assert.equal(sendPhase(meta({ unknown: "in-flight", unknownAt: old }), NOW), "unknown", "the send died mid-press")
  assert.equal(sendPhase(meta({ unknown: "in-flight", unknownAt: null }), NOW), "unknown", "no time: be careful")
  assert.equal(sendPhase(meta({ unknown: "row-not-confirmed", unknownAt: at(0) }), NOW), "unknown")
  assert.equal(sendPhase(meta({ approved: true, approvedAt: at(-1), unknown: "other" }), NOW), "unknown", "unknown wins over an approval")
})

test("sendOf finds a case's row", () => {
  assert.equal(sendOf([meta({ caseId: "x" }), meta({ caseId: "a" })], "a")?.caseId, "a")
  assert.equal(sendOf([], "a"), null)
})

test("every reason send.mjs can give, and every error word, has a sentence in both languages", () => {
  for (const r of ["no-school", "no-text-file", "no-reply-chat", "read-only-chat", "empty-text", "too-long", "unfilled-tag", "pin-like", "db-error", "no-chat-title", "duplicate-title", "lock-held", "locked", "user-active", "not-running", "cannot-read-title", "cannot-read-composer", "wrong-chat-open", "cannot-open-chat", "composer-not-empty", "title-changed", "fill-failed", "composer-mismatch", "submit-failed", "row-not-confirmed", "wrong-chat", "no-access", "no-result", "attach-missing", "attach-not-allowed", "other"]) {
    assert.ok(copy.sendReasons[r as keyof typeof copy.sendReasons], r)
    assert.ok(sendReasonText(r, "ar") && sendReasonText(r, "en"))
  }
  assert.equal(sendReasonText("something new", "en"), copy.sendReasons.other.en, "an unknown word falls back")
  for (const w of ["bad-input", "not-here", "not-ready", "busy", "changed", "unknown-send", "refused", "timeout", "failed", "no-proposal"]) {
    assert.ok(copy.sendErrors[w as keyof typeof copy.sendErrors], w)
  }
  assert.equal(sendErrorText("nope", "en"), copy.sendErrors.failed.en)
})

test("an error is its word, or failed: a script's message never shows", () => {
  assert.equal(errorWord("changed"), "changed")
  assert.equal(errorWord(new Error("busy")), "busy")
  assert.equal(errorWord("c1: refused - the draft changed (hash mismatch) Ahmed +249123"), "failed")
  assert.equal(errorWord(undefined), "failed")
})

test("the in-app doors deliver at once; every other case is a WhatsApp case at the send stage with a draft", () => {
  assert.ok(isInAppDoor("report") && isInAppDoor("chatbot"))
  assert.ok(!isInAppDoor("whatsapp") && !isInAppDoor(null))
  const base = { door: "whatsapp", stage: "send", draftPath: "/d.md" }
  assert.ok(canSendHere(base))
  assert.ok(canSendHere({ ...base, door: null }), "an old row has no door")
  assert.ok(!canSendHere({ ...base, door: "report" }) && !canSendHere({ ...base, door: "chatbot" }))
  assert.ok(!canSendHere({ ...base, stage: "review" }) && !canSendHere({ ...base, draftPath: null }))
})

// ---- apply ----

const view = (over: Partial<FixView> = {}): FixView => ({ verb: "place-student", people: [{ arg: "who", name: "Test Student" }], sectionName: null, sections: null, role: null, ...over })

test("the fix reads in plain words with the real name, or the tag when there is no name", () => {
  assert.equal(fixSentence(view(), "en"), "Put Test Student in the grade's only section.")
  assert.equal(fixSentence(view({ sectionName: "5 A" }), "en"), "Put Test Student in 5 A.")
  assert.equal(fixSentence(view({ people: [{ arg: "who", name: "[STUDENT_1]" }] }), "en"), "Put [STUDENT_1] in the grade's only section.")
  const move = view({ verb: "move-classes", people: [{ arg: "from", name: "One" }, { arg: "to", name: "Two" }], sections: "all" })
  assert.equal(fixSentence(move, "en"), "Move classes (all) from One to Two.")
  assert.equal(fixSentence({ ...move, sections: "5 A,5 B" }, "en"), "Move classes (5 A,5 B) from One to Two.")
  assert.equal(fixSentence(view({ verb: "set-role", role: "ADMIN" }), "en"), "Make Test Student an admin.")
  assert.equal(fixSentence(view({ verb: "set-role", role: "TEACHER" }), "ar"), "اجعل Test Student معلماً.")
  assert.equal(fixSentence(view({ verb: "first-login" }), "en"), "Create a first sign-in for Test Student.")
  assert.equal(fixSentence(view({ verb: "nuke" }), "en"), "", "an unknown verb says nothing")
})

test("the counts read as a line, zeros left out, unknown names kept", () => {
  assert.equal(fixCountsLine({ counts: [{ name: "timetables", n: 12 }, { name: "sessions", n: 0 }, { name: "subjectTeachers", n: 2 }] }, "en"), "12 timetable slots · 2 subject links")
  assert.equal(fixCountsLine({ counts: [{ name: "widgets", n: 3 }] }, "en"), "3 widgets")
  assert.equal(fixCountsLine({ counts: [] }, "ar"), "")
})

test("every word fix.mjs can refuse with has a sentence in both languages", () => {
  for (const w of ["bad-args", "unknown-school", "unknown-verb", "no-mask", "unknown-tag", "wrong-kind", "not-found", "ambiguous", "window-closed", "live-class", "need-expect", "hash-mismatch", "rolled-back", "backup-failed", "db-error", "no-grade", "already-placed", "grade-has-no-section", "needs-section", "section-not-in-grade", "same-teacher", "target-inactive", "section-not-found", "nothing-to-move", "splits-combined-class", "clash", "role-not-supported", "already-that-role", "suspended", "no-login", "already-has-login", "inactive", "issue-login-failed", "other"]) {
    assert.ok(fixRefusalText(w, "en") && fixRefusalText(w, "ar"), w)
  }
  assert.equal(fixRefusalText(null, "en"), copy.fixRefusals.other.en)
  assert.equal(fixRefusalText("new-word", "ar"), copy.fixRefusals.other.ar)
  assert.equal(copy.fixWindow.en, "Changes to the school wait until 21:00")
})

test("supportViewOfSource maps the gear tab sources, keeping support-panel as waiting", () => {
  assert.equal(supportViewOfSource("support-panel"), "waiting")
  assert.equal(supportViewOfSource("support-open"), "open")
  assert.equal(supportViewOfSource("support-knowledge"), "knowledge")
  assert.equal(supportViewOfSource("support-trial"), "trial")
  assert.equal(supportViewOfSource("support-jobs"), "jobs")
  assert.equal(supportViewOfSource("sales-jobs"), null)
  assert.equal(supportViewOfSource("toString"), null)
  assert.equal(supportViewOfSource(null), null)
  assert.equal(SUPPORT_SOURCES.length, 15)
  assert.ok(SUPPORT_SOURCES.every((s) => supportViewOfSource(s) !== null))
})

test("the new subs' tab sources each draw one view, and the page route knows them too", () => {
  const pairs = { "support-whatsapp": "whatsapp", "support-chatbot": "chatbot", "support-doors": "doors", "support-health": "health", "support-guides": "guides", "support-videos": "videos", "support-gaps": "gaps", "support-reports": "reports", "support-accepted": "accepted", "support-fixing": "fixing" }
  for (const [source, view] of Object.entries(pairs)) {
    assert.equal(supportViewOfSource(source), view)
    assert.equal(viewOf(view), view)
    assert.equal(helpViewOf(view), view)
  }
  assert.equal(helpViewOf("waiting"), null)
  assert.equal(helpViewOf(null), null)
  assert.equal(supportViewOfSource("support-answers"), null)
})

test("the queue of a case is the loop's word, else derived from the stage", () => {
  assert.equal(queueOf(c("a", { queue: "thinking" })), "thinking")
  assert.equal(queueOf(c("a", { queue: "" as never, stage: "done" })), "done")
  assert.equal(queueOf(c("a", { queue: "weird" as never, stage: "send" })), "new")
})

test("the columns are in queue order, tightest deadline first, and done shows only the latest few", () => {
  const done = Array.from({ length: DONE_SHOWN + 3 }, (_, i) => c(`d${i}`, { queue: "done", stage: "done", updatedAt: at(-i) }))
  const cols = queueColumns([c("late", { queue: "waiting", slaDueAt: at(9) }), c("soon", { queue: "waiting", slaDueAt: at(1) }), c("n"), ...done])
  assert.deepEqual(Object.keys(cols), [...QUEUES])
  assert.deepEqual(cols.waiting.map((x) => x.id), ["soon", "late"])
  assert.deepEqual(cols.new.map((x) => x.id), ["n"])
  assert.deepEqual(cols.done.map((x) => x.id), ["d0", "d1", "d2", "d3", "d4"])
  assert.equal(queueTotal(cols), 3)
})

test("the automatic answer reads as live, shadow, pack-off, off or unknown", () => {
  assert.equal(autoState({ on: true, enabled: true, mode: "live" }), "live")
  assert.equal(autoState({ on: true, enabled: true, mode: "shadow" }), "shadow")
  assert.equal(autoState({ on: true, enabled: false, mode: "shadow" }), "pack-off")
  assert.equal(autoState({ on: false, enabled: true, mode: "shadow" }), "off")
  assert.equal(autoState(null), "unknown")
})

test("a station's time and an attachment's label are short words", () => {
  assert.equal(stationMs(null), "")
  assert.equal(stationMs(250), "250 ms")
  assert.equal(stationMs(1800), "1.8 s")
  assert.equal(attachLabel({ kind: "video", slug: "login", file: "video.mp4", url: null }), "video.mp4")
  assert.equal(attachLabel({ kind: "guide", slug: "login", file: null, url: "https://hogwarts.databayt.org/g" }), "hogwarts.databayt.org")
  assert.equal(attachLabel({ kind: "guide", slug: "login", file: null, url: null }), "login")
})
