import assert from "node:assert/strict"
import { test } from "node:test"

import { classify, classifyThread, type Ctx, focusScore, hotTasks, isNewsletter, MENU_REPOS, needsYou, type Row } from "./context.ts"

const NOW = Date.parse("2026-12-05T12:00:00Z")
const ctx = (over: Partial<Ctx> = {}): Ctx => ({
  repos: MENU_REPOS,
  contacts: new Map(),
  tasks: [],
  own: ["hi@databayt.org", "sales@databayt.org"],
  now: NOW,
  ...over,
})

const row = (over: Partial<Row> = {}): Row => ({
  address: "hi@databayt.org",
  from: { name: "Someone", addr: "someone@example.com" },
  to: [{ name: "", addr: "hi@databayt.org" }],
  subject: "Hello",
  snippet: "",
  date: "2026-12-05T11:00:00Z",
  ...over,
})
const thread = (...items: Row[]) => ({ items, latest: items[0] })

test("classify: a GitHub subject names the repo, the department and the issue", () => {
  const c = classify(row({ from: { name: "GitHub", addr: "notifications@github.com" }, subject: "[databayt/hogwarts] Fix login (#123)" }), ctx())
  assert.deepEqual(c, { dept: "tech", repo: "hogwarts", issues: ["databayt/hogwarts#123"] })
  // A repo that is not on the menu is not a repo.
  assert.equal(classify(row({ subject: "[databayt/unknown] x (#4)" }), ctx()).repo, null)
})

test("classify: refs, domains and repo names in the text", () => {
  assert.deepEqual(classify(row({ subject: "About mkan#45" }), ctx()), { dept: null, repo: "mkan", issues: ["databayt/mkan#45"] })
  assert.equal(classify(row({ snippet: "see databayt/kun#9 please" }), ctx()).repo, "kun")
  assert.equal(classify(row({ from: { name: "", addr: "head@alabidae.balqalam.com" } }), ctx()).repo, "hogwarts")
  assert.equal(classify(row({ from: { name: "", addr: "x@mkan.sd" } }), ctx()).repo, "mkan")
  assert.equal(classify(row({ from: { name: "", addr: "me@databayt.org" } }), ctx()).repo, null)
  assert.equal(classify(row({ subject: "Question about catalog export" }), ctx()).repo, "catalog")
  const known = new Map([["a@school.org", { org: "balqalam.com" }]])
  assert.equal(classify(row({ from: { name: "", addr: "a@school.org" } }), ctx({ contacts: known })).repo, "hogwarts")
})

test("classify: sales@ is sales; hi@ is decided by the words, English and Arabic", () => {
  assert.equal(classify(row({ address: "sales@databayt.org" }), ctx()).dept, "sales")
  assert.equal(classify(row({ subject: "Invoice 2026-14" }), ctx()).dept, "sales")
  assert.equal(classify(row({ subject: "فاتورة شهر ديسمبر" }), ctx()).dept, "sales")
  assert.equal(classify(row({ subject: "عرض سعر للمدرسة" }), ctx()).dept, "sales")
  assert.equal(classify(row({ subject: "لا أستطيع الدخول" }), ctx()).dept, "support")
  assert.equal(classify(row({ subject: "I can't log in" }), ctx()).dept, "support")
  assert.equal(classify(row({ subject: "Partnership proposal" }), ctx()).dept, "business")
  assert.equal(classify(row({ subject: "Hello" }), ctx()).dept, null)
})

test("classifyThread: the first signal of any message wins", () => {
  const th = thread(row({ subject: "Re: x" }), row({ subject: "[databayt/mkan] y (#2)", from: { name: "", addr: "notifications@github.com" } }))
  assert.deepEqual(classifyThread(th, ctx()), { dept: "tech", repo: "mkan", issues: ["databayt/mkan#2"] })
})

test("focusScore: waiting on us, and an answered thread is not", () => {
  const f = focusScore(thread(row()), ctx())
  assert.deepEqual(f.reasons, ["waiting"])
  assert.ok(f.score > 0)
  assert.deepEqual(focusScore(thread(row({ answered: true })), ctx()), { score: 0, reasons: [] })
  // The latest message is ours: nothing waits.
  assert.equal(focusScore(thread(row({ from: { name: "", addr: "hi@databayt.org" } }), row()), ctx()).score, 0)
})

test("focusScore: unanswered for more than a day scores higher", () => {
  const fresh = focusScore(thread(row()), ctx()).score
  const old = focusScore(thread(row({ date: "2026-12-03T11:00:00Z" })), ctx()).score
  assert.ok(old > fresh)
})

test("focusScore: a newsletter is excluded", () => {
  assert.equal(focusScore(thread(row({ from: { name: "", addr: "no-reply@shop.com" } })), ctx()).score, 0)
  assert.equal(focusScore(thread(row({ from: { name: "", addr: "news@shop.com" }, snippet: "Click to unsubscribe" })), ctx()).score, 0)
  assert.equal(isNewsletter(row({ from: { name: "", addr: "notifications@github.com" }, snippet: "unsubscribe" })), false)
})

test("focusScore: known senders and money words add reasons", () => {
  const contacts = new Map([["amal@school.org", { org: null }]])
  const f = focusScore(thread(row({ from: { name: "Amal", addr: "amal@school.org" }, subject: "Payment sent" })), ctx({ contacts }))
  assert.deepEqual(f.reasons, ["waiting", "known", "money"])
  const d = focusScore(thread(row({ from: { name: "", addr: "x@balqalam.com" } })), ctx())
  assert.ok(d.reasons.includes("known"))
  assert.ok(!focusScore(thread(row({ from: { name: "", addr: "x@databayt.org" } })), ctx()).reasons.includes("known"))
})

test("focusScore: a sprint-issue mention scores highest", () => {
  const tasks = hotTasks({
    sprint: { title: "Sprint 12" },
    board: [
      { repo: "hogwarts", number: 77, priority: 2, sprint: "Sprint 12" },
      { repo: "mkan", number: 5, priority: 1, sprint: null },
      { repo: "kun", number: 6, priority: 3, sprint: null },
    ],
    mine: [{ repo: "codebase", number: 8, priority: null, sprint: null }],
  })
  assert.deepEqual(tasks.map((t) => `${t.repo}#${t.number}`).sort(), ["codebase#8", "hogwarts#77", "mkan#5"])
  const c = ctx({ tasks, contacts: new Map([["amal@school.org", { org: null }]]) })
  const money = thread(row({ from: { name: "", addr: "amal@school.org" }, subject: "Invoice question", date: "2026-12-01T10:00:00Z" }))
  const sprint = thread(row({ subject: "Re: hogwarts#77 login fails" }))
  const f = focusScore(sprint, c)
  assert.deepEqual(f.reasons, ["waiting", "sprint"])
  assert.equal(f.issue, "databayt/hogwarts#77")
  assert.ok(f.score > focusScore(money, c).score)
  // An issue that is not on the board is just a mention.
  assert.deepEqual(focusScore(thread(row({ subject: "kun#999" })), c).reasons, ["waiting"])
  // The group: two signals needed, best first, capped.
  const group = needsYou([money, sprint, thread(row({ subject: "plain" }))], c, 5)
  assert.deepEqual(group.map((g) => g.thread), [sprint, money])
  assert.equal(needsYou([sprint, money], c, 1).length, 1)
})
