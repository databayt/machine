import assert from "node:assert/strict"
import { test } from "node:test"

import {
  buttonLabel,
  cardAction,
  cards,
  deeplinkRoute,
  effectiveAction,
  findRequest,
  guideLine,
  isCard,
  nextCard,
  openRequestFor,
  reduceRequest,
  requestIdle,
  requestLine,
  type MachineRequestLike,
} from "./concierge-pure.ts"
import type { StepStatus, StepView } from "./types.ts"

const step = (id: string, over: Record<string, unknown> = {}): StepView =>
  ({
    id,
    stage: "accounts",
    title: { en: id, ar: id },
    os: [],
    departments: [],
    roles: [],
    after: [],
    human: true,
    check: null,
    fix: null,
    update: null,
    uninstall: null,
    guide: null,
    kind: null,
    task: null,
    tasks: [],
    url: null,
    request: null,
    deeplink: null,
    fallback: null,
    gate: null,
    gateFor: null,
    status: "human" as StepStatus,
    detail: "",
    ...over,
  }) as StepView

const stages = [{ id: "identity", title: null }, { id: "accounts", title: null }, { id: "agents", title: null }]

test("kind -> button: a page opens its task, a request asks, a person goes to the link", () => {
  assert.deepEqual(cardAction(step("a", { kind: "page", task: "github-device" }), "en"), { type: "task", task: "github-device", tasks: ["github-device"] })
  assert.deepEqual(
    cardAction(step("k", { kind: "page", task: "openrouter-key", tasks: ["openrouter-key", "nvidia-key", "aistudio-key"] }), "en"),
    { type: "task", task: "openrouter-key", tasks: ["openrouter-key", "nvidia-key", "aistudio-key"] },
  )
  assert.deepEqual(cardAction(step("f", { kind: "page", url: "https://www.figma.com/login" }), "en"), { type: "task", task: null, tasks: [] })
  assert.deepEqual(cardAction(step("r", { kind: "request", request: { type: "crm.user", workspace: "mkan" } }), "en"), {
    type: "request",
    request: { type: "crm.user", workspace: "mkan" },
  })
  assert.deepEqual(cardAction(step("p", { kind: "person", deeplink: "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles" }), "en"), { type: "open" })
  assert.deepEqual(cardAction(step("p", { kind: "person", deeplink: "https://brew.sh" }), "ar"), { type: "open" })
  assert.deepEqual(cardAction(step("p", { kind: "person", deeplink: "kun://settings/general" }), "ar"), { type: "route", path: "/ar/settings/general/" })
})

test("a card the catalog does not make clear falls back to the step's own fix", () => {
  assert.deepEqual(cardAction(step("a", { kind: "page" }), "en"), { type: "fix" })
  assert.deepEqual(cardAction(step("a", { kind: "request" }), "en"), { type: "fix" })
  assert.deepEqual(cardAction(step("a", { kind: "person" }), "en"), { type: "fix" })
  assert.deepEqual(cardAction(step("a", { kind: "person", deeplink: "kun://bad path" }), "en"), { type: "fix" })
})

test("buttons carry their words in both languages", () => {
  assert.equal(buttonLabel({ type: "task", task: "x", tasks: ["x"] }, false), "Open the page")
  assert.equal(buttonLabel({ type: "request", request: { type: "mailbox", workspace: null } }, false), "Ask Abdout")
  assert.notEqual(buttonLabel({ type: "open" }, true), buttonLabel({ type: "open" }, false))
})

test("kun:// maps to an app route in the language, and nothing else does", () => {
  assert.equal(deeplinkRoute("kun://settings/general", "en"), "/en/settings/general/")
  assert.equal(deeplinkRoute("kun://settings", "ar"), "/ar/settings/")
  assert.equal(deeplinkRoute("kun://", "en"), null)
  assert.equal(deeplinkRoute("kun://../etc", "en"), null)
  assert.equal(deeplinkRoute("kun://Settings/x", "en"), null)
  assert.equal(deeplinkRoute("https://brew.sh", "en"), null)
})

test("only a failing person step is a card; silent, blocked, passing and removed ones are not", () => {
  assert.equal(isCard(step("a", { kind: "page", status: "human" })), true)
  assert.equal(isCard(step("a", { kind: "request", status: "fail" })), true)
  assert.equal(isCard(step("a", { kind: "silent", status: "fail" })), false)
  assert.equal(isCard(step("a", { kind: null, status: "human" })), false)
  assert.equal(isCard(step("a", { kind: "page", status: "blocked" })), false)
  assert.equal(isCard(step("a", { kind: "page", status: "pass" })), false)
  assert.equal(isCard(step("a", { kind: "page", status: "pending" })), false)
  assert.equal(isCard(step("a", { kind: "page", status: "human" }), ["a"]), false)
})

test("a silent step the runner gave up on shows its fallback page", () => {
  const ssh = step("github.ssh", { kind: "silent", status: "human", fallback: { kind: "page", task: "github-device", tasks: [], url: null, request: null, deeplink: null } })
  assert.equal(effectiveAction(ssh).kind, "page")
  assert.equal(isCard(ssh), true)
  assert.deepEqual(cardAction(ssh, "en"), { type: "task", task: "github-device", tasks: ["github-device"] })
  assert.equal(isCard({ ...ssh, status: "pass" }), false)
  assert.equal(effectiveAction({ ...ssh, status: "pass" }).kind, "silent")
})

test("the next card follows stage order, then catalog order, and skips what was put off", () => {
  const steps = [
    step("agents.one", { stage: "agents", kind: "page", url: "https://a.com" }),
    step("acct.two", { stage: "accounts", kind: "request", request: { type: "mailbox", workspace: null } }),
    step("id.one", { stage: "identity", kind: "page", task: "github-device" }),
    step("acct.one", { stage: "accounts", kind: "person", deeplink: "https://brew.sh" }),
    step("done", { stage: "identity", kind: "page", status: "pass" }),
    step("quiet", { stage: "identity", kind: "silent", status: "fail" }),
  ]
  assert.deepEqual(cards(steps, stages).map((s) => s.id), ["id.one", "acct.two", "acct.one", "agents.one"])
  assert.equal(nextCard(steps, stages)?.id, "id.one")
  assert.equal(nextCard(steps, stages, [], ["id.one"])?.id, "acct.two")
  assert.equal(nextCard(steps, stages, ["id.one"], ["acct.two"])?.id, "acct.one")
  assert.equal(nextCard(steps, stages, [], ["id.one", "acct.two", "acct.one", "agents.one"]), null)
  assert.equal(nextCard([], stages), null)
})

test("a stage the list does not know comes last", () => {
  const steps = [step("x", { stage: "newstage", kind: "page", url: "https://a.com" }), step("y", { stage: "agents", kind: "page", url: "https://a.com" })]
  assert.deepEqual(cards(steps, stages).map((s) => s.id), ["y", "x"])
})

test("the guide line is the first paragraph in the person's language, as plain text", () => {
  const g = { en: "Sign in with **your** account: [GitHub](https://github.com) opens.\n\nSecond paragraph.", ar: "سجّل الدخول.", doc: null, video: null }
  assert.equal(guideLine(g, false), "Sign in with your account: GitHub opens.")
  assert.equal(guideLine(g, true), "سجّل الدخول.")
  assert.equal(guideLine({ ...g, ar: "" }, true), "Sign in with your account: GitHub opens.")
  assert.equal(guideLine(null, false), "")
  assert.equal(guideLine({ en: "x".repeat(400), ar: "", doc: null, video: null }, false).length, 240)
})

const req = (status: MachineRequestLike["status"], over: Partial<MachineRequestLike> = {}): MachineRequestLike => ({
  id: "r1",
  type: "crm.user",
  workspace: "mkan",
  status,
  note: null,
  createdAt: "2026-12-04T10:00:00Z",
  ...over,
})

test("an errand moves idle, asking, waiting, done", () => {
  let s = reduceRequest(requestIdle, { t: "ask" })
  assert.equal(s.phase, "asking")
  s = reduceRequest(s, { t: "seen", request: req("pending") })
  assert.deepEqual([s.phase, s.status, s.id], ["waiting", "pending", "r1"])
  s = reduceRequest(s, { t: "seen", request: req("approved") })
  assert.deepEqual([s.phase, s.status], ["waiting", "approved"])
  s = reduceRequest(s, { t: "seen", request: null })
  assert.equal(s.phase, "waiting")
  s = reduceRequest(s, { t: "seen", request: req("done") })
  assert.equal(s.phase, "done")
  assert.equal(reduceRequest(s, { t: "seen", request: req("pending") }).phase, "done")
})

test("a declined or failed errand shows its note and can be asked again", () => {
  const waiting = reduceRequest(reduceRequest(requestIdle, { t: "ask" }), { t: "seen", request: req("pending") })
  const no = reduceRequest(waiting, { t: "seen", request: req("declined", { note: "not this month" }) })
  assert.deepEqual([no.phase, no.note], ["refused", "not this month"])
  assert.equal(requestLine(no, false), "not this month")
  assert.equal(reduceRequest(no, { t: "ask" }).phase, "refused")
  assert.equal(reduceRequest(no, { t: "retry" }).phase, "idle")
  assert.equal(reduceRequest(waiting, { t: "seen", request: req("failed") }).note, "failed")
})

test("an ask that fails shows the message and can be retried; a waiting errand ignores a late error", () => {
  const asking = reduceRequest(requestIdle, { t: "ask" })
  const err = reduceRequest(asking, { t: "error", message: "could not reach kun" })
  assert.deepEqual([err.phase, err.note], ["error", "could not reach kun"])
  assert.equal(reduceRequest(err, { t: "retry" }).phase, "idle")
  const waiting = reduceRequest(asking, { t: "seen", request: req("pending") })
  assert.equal(reduceRequest(waiting, { t: "error", message: "x" }).phase, "waiting")
})

test("a card reopened after a restart resumes the open request, never a closed one", () => {
  const list = [
    req("done", { id: "old", createdAt: "2026-11-01T00:00:00Z" }),
    req("pending", { id: "mid", createdAt: "2026-12-01T00:00:00Z" }),
    req("approved", { id: "new", createdAt: "2026-12-03T00:00:00Z" }),
    req("pending", { id: "other", workspace: "hogwarts" }),
  ]
  assert.equal(openRequestFor(list, { type: "crm.user", workspace: "mkan" })?.id, "new")
  assert.equal(openRequestFor(list, { type: "mailbox", workspace: null }), null)
  assert.equal(openRequestFor([req("done")], { type: "crm.user", workspace: "mkan" }), null)
  assert.equal(findRequest(list, "mid")?.id, "mid")
  assert.equal(findRequest(list, null), null)
})

test("the waiting line says which half it is in", () => {
  const w = (status: "pending" | "approved") => ({ phase: "waiting" as const, id: "r", status, note: "" })
  assert.match(requestLine(w("pending"), false), /Asked Abdout/)
  assert.match(requestLine(w("approved"), false), /Approved/)
  assert.equal(requestLine(requestIdle, false), "")
})
