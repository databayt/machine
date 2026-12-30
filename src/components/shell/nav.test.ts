// node --test src/components/shell/nav.test.ts (Node strips the types; no runner dependency).
import assert from "node:assert/strict"
import { test } from "node:test"

import { APP_STAGES, APPS, isApp } from "../apps/registry.ts"
import { CONNECTORS } from "../plugins/registry.ts"
import { backHref, buildTree, CALENDAR_BOXES, CALENDAR_VIEWS, MESSAGES_BOXES, calendarHref, messagesHref, MATHEMATICS_CHILDREN, dirOfItem, splitPath, stageCounts, trailOf } from "./nav.ts"

const q = (s: string) => new URLSearchParams(s)
const trail = (path: string, search = "") => trailOf(path, q(search))

test("splitPath drops the slash and the locale", () => {
  assert.deepEqual(splitPath("/ar/setup/"), { lang: "ar", rest: "/setup" })
  assert.deepEqual(splitPath("/en"), { lang: "en", rest: "" })
})

test("issues is the first parent: the view the mega menu opens on", () => {
  assert.deepEqual(trail("/en/issues/"), { parent: "issues", child: null, leaf: null })
  assert.equal(backHref("/en/issues/", q("")), "/en/")
})

test("sessions, and places outside the tree", () => {
  assert.deepEqual(trail("/en/sessions/"), { parent: "sessions", child: null, leaf: null })
  assert.deepEqual(trail("/en/"), { parent: null, child: null, leaf: null })
  assert.deepEqual(trail("/en/nowhere/"), { parent: null, child: null, leaf: null })
})

test("docs and mathematics are places of their own, and back goes home", () => {
  assert.deepEqual(trail("/en/docs/"), { parent: "docs", child: null, leaf: null })
  assert.deepEqual(trail("/ar/mathematics/"), { parent: "mathematics", child: null, leaf: null })
  assert.equal(backHref("/en/docs/", q("")), "/en/")
  assert.equal(backHref("/ar/mathematics/", q("")), "/ar/")
})

test("points is mathematics' child: the same page with ?view=points; back goes up to mathematics", () => {
  assert.deepEqual(trail("/en/mathematics/", "view=points"), { parent: "mathematics", child: "points", leaf: null })
  assert.deepEqual(trail("/ar/mathematics/", "view=points"), { parent: "mathematics", child: "points", leaf: null })
  // Any other view is the docs page itself.
  assert.deepEqual(trail("/en/mathematics/", "view=other"), { parent: "mathematics", child: null, leaf: null })
  assert.equal(backHref("/en/mathematics/", q("view=points")), "/en/mathematics/")
  assert.equal(MATHEMATICS_CHILDREN[0].id, "points")
  assert.equal(MATHEMATICS_CHILDREN[0].href("ar"), "/ar/mathematics/?view=points")
})

test("setup lives in settings: the stage (prefixed) is the child, the step the leaf", () => {
  assert.deepEqual(trail("/en/setup/"), { parent: "settings", child: null, leaf: null })
  assert.deepEqual(trail("/en/setup/", "stage=repos"), { parent: "settings", child: "stage:repos", leaf: null })
  assert.deepEqual(trail("/ar/setup/", "stage=repos&step=all"), { parent: "settings", child: "stage:repos", leaf: "all" })
  // A stage that shares a Settings page's id stays apart from it.
  assert.notEqual(trail("/en/setup/", "stage=agents").child, trail("/en/agents/").child)
  assert.equal(trail("/en/setup/", "step=all").leaf, null)
})

test("root: .claude is the child, its five folders the leaf; anything else is root alone", () => {
  assert.deepEqual(trail("/en/root/"), { parent: "root", child: null, leaf: null })
  assert.deepEqual(trail("/en/root/", "dir=.claude"), { parent: "root", child: ".claude", leaf: null })
  assert.deepEqual(trail("/en/root/", "dir=skills"), { parent: "root", child: ".claude", leaf: "skills" })
  assert.deepEqual(trail("/en/root/", "dir=skills&item=skill:funnel"), { parent: "root", child: ".claude", leaf: "skills" })
  assert.deepEqual(trail("/en/root/", "dir=bogus&item=skill:funnel"), { parent: "root", child: null, leaf: null })
})

test("plugins: the item rides on the query and is the child", () => {
  assert.deepEqual(trail("/en/plugins/"), { parent: "plugins", child: null, leaf: null })
  assert.deepEqual(trail("/ar/plugins/", "item=blender"), { parent: "plugins", child: "blender", leaf: null })
})

test("registry: the item is a login and is the child", () => {
  assert.deepEqual(trail("/en/registry/"), { parent: "registry", child: null, leaf: null })
  assert.deepEqual(trail("/ar/registry/", "item=moed"), { parent: "registry", child: "moed", leaf: null })
})

test("apps live inside plugins: the item is a readiness step id, and /apps is gone", () => {
  assert.deepEqual(trail("/ar/plugins/", "item=claude.cli"), { parent: "plugins", child: "claude.cli", leaf: null })
  assert.deepEqual(trail("/en/apps/"), { parent: null, child: null, leaf: null })
})

test("plugin ids and app ids never collide", () => {
  const plugins = new Set(CONNECTORS.map((c) => c.id))
  assert.deepEqual(APPS.filter((a) => plugins.has(a.id)).map((a) => a.id), [])
})

test("settings: the view and the four routes are its children", () => {
  assert.deepEqual(trail("/en/settings/"), { parent: "settings", child: null, leaf: null })
  assert.equal(trail("/en/settings/", "view=general").child, "general")
  assert.equal(trail("/en/settings/", "view=other").child, null)
  for (const r of ["model", "agents", "config", "health", "engine", "computer", "read"]) assert.deepEqual(trail(`/en/${r}/`), { parent: "settings", child: r, leaf: null })
})

test("accounts: a settings child on the engine, with the open service as its leaf and Back to the list", () => {
  assert.deepEqual(trail("/en/accounts/"), { parent: "settings", child: "accounts", leaf: null })
  assert.deepEqual(trail("/en/accounts/", "item=github&for=person"), { parent: "settings", child: "accounts", leaf: "github" })
  assert.equal(backHref("/en/accounts/", new URLSearchParams("item=github&for=person")), "/en/accounts/")
  assert.equal(backHref("/en/accounts/", new URLSearchParams("")), "/en/settings/")
  const input = { isAr: false, inApp: true, engine: false, stages: [], steps: [] }
  const kids = (engine: boolean) => buildTree({ ...input, engine }).find((x) => x.id === "settings")?.children?.map((c) => c.id)
  assert.ok(!kids(false)?.includes("accounts"))
  const accounts = buildTree({ ...input, engine: true }).find((x) => x.id === "settings")?.children?.find((c) => c.id === "accounts")
  assert.equal(accounts?.href("ar"), "/ar/accounts/")
  assert.deepEqual(accounts?.label, { en: "Accounts", ar: "الحسابات" })
})

test("jobs: a settings child on the engine, with the open job as its leaf and Back to the list", () => {
  assert.deepEqual(trail("/en/jobs/"), { parent: "settings", child: "jobs", leaf: null })
  assert.deepEqual(trail("/en/jobs/", "item=gh%3Adatabayt%2Fkun%2Fx.yml"), { parent: "settings", child: "jobs", leaf: "gh:databayt/kun/x.yml" })
  assert.equal(backHref("/en/jobs/", new URLSearchParams("item=domains")), "/en/jobs/")
  assert.equal(backHref("/en/jobs/", new URLSearchParams("")), "/en/settings/")
  const input = { isAr: false, inApp: true, engine: false, stages: [], steps: [] }
  const kids = (engine: boolean) => buildTree({ ...input, engine }).find((x) => x.id === "settings")?.children?.map((c) => c.id)
  assert.ok(!kids(false)?.includes("jobs"))
  const jobs = buildTree({ ...input, engine: true }).find((x) => x.id === "settings")?.children?.find((c) => c.id === "jobs")
  assert.equal(jobs?.href("ar"), "/ar/jobs/")
  assert.deepEqual(jobs?.label, { en: "Jobs", ar: "المهام المجدولة" })
})

test("stage counts skip `skip` steps and count pass, fixed, updated as done", () => {
  const c = stageCounts([
    { stage: "a", status: "pass" },
    { stage: "a", status: "fixed" },
    { stage: "a", status: "updated" },
    { stage: "a", status: "fail" },
    { stage: "a", status: "skip" },
    { stage: "b", status: "skip" },
  ])
  assert.deepEqual(c, { a: { done: 3, total: 4 } })
})

test("tree: gating, and setup's children without the app stages", () => {
  const stages = ["identity", "foundation", "agents", "repos", "tools"].map((id) => ({ id, title: null }))
  const input = { isAr: false, inApp: false, engine: false, stages, steps: [] }
  const ids = (n: ReturnType<typeof buildTree>, p: string) => n.find((x) => x.id === p)?.children?.map((c) => c.id)
  assert.deepEqual(ids(buildTree(input), "settings"), ["general", "stage:identity", "stage:repos"])
  assert.deepEqual(ids(buildTree({ ...input, inApp: true }), "settings"), ["general", "space", "mail", "model", "agents", "config", "computer", "read", "memory", "health", "delivery", "stage:identity", "stage:repos"])
  assert.deepEqual(ids(buildTree({ ...input, inApp: true, engine: true }), "settings"), ["general", "space", "mail", "model", "agents", "config", "computer", "read", "memory", "health", "delivery", "engine", "jobs", "accounts", "stage:identity", "stage:repos"])
  assert.deepEqual(ids(buildTree(input), "root"), [".claude", "repos"])
  const repos = buildTree(input).find((x) => x.id === "root")?.children?.find((c) => c.id === "repos")
  assert.equal(repos?.href("ar"), "/ar/root/?dir=repos")
  assert.deepEqual(trail("/en/root/", "dir=repos"), { parent: "root", child: "repos", leaf: null })
})

test("tree: the six parents in the order a person works", () => {
  const input = { isAr: false, inApp: false, engine: false, stages: [], steps: [] }
  const tree = buildTree(input)
  assert.deepEqual(tree.map((n) => n.id), ["issues", "sessions", "plugins", "root", "registry", "settings"])
  const kids = (p: string) => tree.find((n) => n.id === p)?.children ?? []
  assert.ok(kids("plugins").some((k) => k.id === "blender" && k.href("en") === "/en/plugins/?item=blender"))
  assert.ok(kids("plugins").some((k) => k.id === "claude.cli" && k.href("en") === "/en/plugins/?item=claude.cli"))
  assert.ok(!kids("plugins").some((k) => k.id.startsWith("launcher.")))
  const ids = kids("plugins").map((k) => k.id)
  assert.ok(ids.indexOf("blender") < ids.indexOf("brew"), "plugins first, then apps")
})

test("tree: the terminal is an app-only parent whose children are the brainstorm seats", () => {
  const seats = [{ id: "claude", name: "Claude" }, { id: "grok", name: "Grok" }]
  const input = { isAr: false, inApp: true, engine: false, stages: [], steps: [], seats }
  const tree = buildTree(input)
  assert.deepEqual(tree.map((n) => n.id), ["issues", "sessions", "terminal", "plugins", "root", "registry", "settings"])
  assert.equal(tree[2].href("ar"), "/ar/terminal/")
  assert.deepEqual(tree[2].children?.map((c) => [c.id, c.label, c.href("en")]), [
    ["claude", "Claude", "/en/brainstorm/?item=claude"],
    ["grok", "Grok", "/en/brainstorm/?item=grok"],
  ])
  assert.ok(!buildTree({ ...input, inApp: false }).some((n) => n.id === "terminal"), "no pty or webviews in a browser")
  assert.deepEqual(trail("/en/terminal/"), { parent: "terminal", child: null, leaf: null })
  assert.equal(backHref("/en/terminal/", q("")), "/en/")
})

test("brainstorm: an open seat is the terminal's child; back goes to the terminal, then the chat", () => {
  assert.deepEqual(trail("/en/brainstorm/"), { parent: "terminal", child: null, leaf: null })
  assert.deepEqual(trail("/ar/brainstorm/", "item=deepseek"), { parent: "terminal", child: "deepseek", leaf: null })
  assert.equal(backHref("/ar/brainstorm/", q("item=deepseek")), "/ar/terminal/")
  assert.equal(backHref("/ar/brainstorm/", q("")), "/ar/")
})

test("support: the view is the child, the case is the leaf, and it is not in the tree", () => {
  assert.deepEqual(trail("/en/support/"), { parent: "support", child: null, leaf: null })
  assert.deepEqual(trail("/ar/support/", "view=waiting"), { parent: "support", child: "waiting", leaf: null })
  assert.deepEqual(trail("/en/support/", "view=open&item=alabidae-1"), { parent: "support", child: "open", leaf: "alabidae-1" })
  assert.equal(trail("/en/support/", "view=bogus&item=x").child, null)
  assert.equal(trail("/en/support/", "view=bogus&item=x").leaf, null)
  assert.equal(backHref("/en/support/", q("view=open&item=alabidae-1")), "/en/support/?view=open")
  assert.equal(backHref("/en/support/", q("view=open")), "/en/support/")
  assert.equal(backHref("/en/support/", q("")), "/en/")
  // Support lives behind the gear in the chat box: never a sidebar parent.
  const input = { isAr: false, inApp: true, engine: false, stages: [], steps: [] }
  assert.ok(!buildTree(input).some((n) => n.id === "support"))
})

test("app stages are Plugins', every app step sits in one, and the hidden checks are not apps", () => {
  assert.deepEqual([...APP_STAGES], ["foundation", "agents", "tools"])
  assert.equal(isApp({ id: "tool.blender", stage: "tools" }), true)
  for (const id of ["launcher.c", "launcher.a", "launcher.o", "launcher.h"]) assert.equal(isApp({ id, stage: "agents" }), false)
  assert.equal(isApp({ id: "gh.login", stage: "identity" }), false)
})

test("an item id names its folder", () => {
  assert.equal(dirOfItem("pack:sales"), "departments")
  assert.equal(dirOfItem("hook:x"), "hooks")
  assert.equal(dirOfItem("nope:x"), null)
})

test("back goes one level up the breadcrumb, and from a parent to the chat", () => {
  const back = (path: string, search = "") => backHref(path, q(search))
  assert.equal(back("/en/setup/", "stage=core&step=git"), "/en/setup/?stage=core")
  assert.equal(back("/en/setup/", "stage=core"), "/en/settings/")
  assert.equal(back("/en/setup/"), "/en/")
  assert.equal(back("/ar/root/", "dir=skills&item=skill:funnel"), "/ar/root/?dir=skills")
  assert.equal(back("/ar/root/", "dir=skills"), "/ar/root/?dir=.claude")
  assert.equal(back("/ar/root/", "dir=.claude"), "/ar/root/")
  assert.equal(back("/ar/plugins/", "item=blender"), "/ar/plugins/")
  assert.equal(back("/ar/plugins/"), "/ar/")
  assert.equal(back("/ar/registry/", "item=moed"), "/ar/registry/")
  assert.equal(back("/ar/registry/"), "/ar/")
  assert.equal(back("/en/config/"), "/en/settings/")
  assert.equal(back("/en/sessions/"), "/en/")
})

test("calendar: the view is its child, the mailbox its leaf, back goes up one level", () => {
  assert.deepEqual(trail("/en/calendar/"), { parent: "calendar", child: null, leaf: null })
  assert.deepEqual(trail("/ar/calendar/", "view=week"), { parent: "calendar", child: "week", leaf: null })
  assert.deepEqual(trail("/ar/calendar/", "view=month&d=2026-12-20&box=sales"), { parent: "calendar", child: "month", leaf: "sales" })
  // The sidebar's generic leaf link says `item`.
  assert.deepEqual(trail("/ar/calendar/", "view=day&item=hi"), { parent: "calendar", child: "day", leaf: "hi" })
  // A view that is not one, a mailbox that is not one, a mailbox with no view: nothing open there.
  assert.deepEqual(trail("/en/calendar/", "view=year&box=hi"), { parent: "calendar", child: null, leaf: null })
  assert.deepEqual(trail("/en/calendar/", "view=day&box=ceo"), { parent: "calendar", child: "day", leaf: null })
  assert.deepEqual(trail("/en/calendar/", "box=hi"), { parent: "calendar", child: null, leaf: null })
  assert.equal(backHref("/en/calendar/", q("view=week&box=hi")), "/en/calendar/?view=week")
  assert.equal(backHref("/en/calendar/", q("view=week")), "/en/calendar/")
  assert.equal(backHref("/en/calendar/", q("")), "/en/")
})

test("calendar's levels: three views, two mailboxes, addresses that name what they hold", () => {
  assert.deepEqual(CALENDAR_VIEWS.map((n) => n.id), ["day", "week", "month"])
  assert.deepEqual(CALENDAR_BOXES.map((n) => n.id), ["hi", "sales"])
  assert.equal(CALENDAR_VIEWS[1].href("ar"), "/ar/calendar/?view=week")
  assert.equal(CALENDAR_BOXES[1].href("en"), "/en/calendar/?box=sales")
  assert.equal(calendarHref("en"), "/en/calendar/")
  assert.equal(calendarHref("ar", { view: "day", day: "2026-12-20", box: "hi" }), "/ar/calendar/?view=day&d=2026-12-20&box=hi")
  // Calendar is a tool-row page: it is not a parent in the tree.
  assert.ok(!buildTree({ isAr: false, inApp: true, engine: true, stages: [], steps: [] }).some((n) => n.id === "calendar"))
})

test("messages: the mailbox is its child, the folder its leaf, back goes up one level", () => {
  assert.deepEqual(trail("/en/messages/"), { parent: "messages", child: null, leaf: null })
  assert.deepEqual(trail("/ar/messages/", "box=hi"), { parent: "messages", child: "hi", leaf: "INBOX" })
  assert.deepEqual(trail("/ar/messages/", "box=sales&folder=Archive"), { parent: "messages", child: "sales", leaf: "Archive" })
  // A mailbox that is not one: nothing open, even with a folder.
  assert.deepEqual(trail("/en/messages/", "box=ceo&folder=Archive"), { parent: "messages", child: null, leaf: null })
  assert.equal(backHref("/en/messages/", q("box=hi&folder=Sent")), "/en/messages/?box=hi")
  assert.equal(backHref("/en/messages/", q("box=hi")), "/en/messages/?box=hi")
  assert.equal(backHref("/en/messages/", q("")), "/en/")
})

test("messages: All Inboxes / Sent / Drafts is the child `all`, its role the leaf", () => {
  assert.deepEqual(trail("/en/messages/", "box=all"), { parent: "messages", child: "all", leaf: "inbox" })
  assert.deepEqual(trail("/ar/messages/", "box=all&folder=sent"), { parent: "messages", child: "all", leaf: "sent" })
  assert.deepEqual(trail("/en/messages/", "box=ALL&folder=junk"), { parent: "messages", child: "all", leaf: "junk" })
  assert.deepEqual(trail("/en/messages/", "box=all&folder=bogus"), { parent: "messages", child: "all", leaf: "inbox" })
  // The open message does not change the place.
  assert.deepEqual(trail("/en/messages/", "box=all&folder=drafts&uid=4&a=hi&f=Drafts"), { parent: "messages", child: "all", leaf: "drafts" })
  assert.equal(backHref("/en/messages/", q("box=all&folder=sent")), "/en/messages/?box=all")
  assert.equal(messagesHref("en", "all"), "/en/messages/?box=all")
  assert.equal(messagesHref("ar", "all", "sent"), "/ar/messages/?box=all&folder=sent")
  assert.equal(messagesHref("en", "all", "Archive"), "/en/messages/?box=all&folder=archive")
  assert.equal(messagesHref("en", "all", "junk"), "/en/messages/?box=all&folder=junk")
  assert.equal(messagesHref("en", "all", "bogus"), "/en/messages/?box=all")
})

test("messages' levels: the six generic folders, folder addresses keep the server's name", () => {
  assert.deepEqual(MESSAGES_BOXES.map((n) => n.id), ["inbox", "drafts", "sent", "archive", "junk", "trash"])
  assert.equal(MESSAGES_BOXES[0].href("en"), "/en/messages/?box=all")
  assert.equal(MESSAGES_BOXES[3].href("ar"), "/ar/messages/?box=all&folder=archive")
  assert.equal(messagesHref("en", "hi", "INBOX"), "/en/messages/?box=hi")
  assert.equal(messagesHref("en", "hi", "INBOX.Sent Items"), "/en/messages/?box=hi&folder=INBOX.Sent+Items")
  assert.equal(messagesHref("en"), "/en/messages/")
  assert.ok(!buildTree({ isAr: false, inApp: true, engine: true, stages: [], steps: [] }).some((n) => n.id === "messages"))
})

test("repositories: a parent with no child; back goes to the chat; not in the tree", () => {
  assert.deepEqual(trail("/en/repositories/", ""), { parent: "repositories", child: null, leaf: null })
  assert.equal(backHref("/en/repositories/", q("")), "/en/")
  assert.ok(!buildTree({ isAr: false, inApp: true, engine: true, stages: [], steps: [] }).some((n) => n.id === "repositories"))
})

test("contacts: a parent with no child; back goes to the chat; not in the tree", () => {
  assert.deepEqual(trail("/en/contacts/", "box=sales"), { parent: "contacts", child: null, leaf: null })
  assert.equal(backHref("/en/contacts/", q("box=sales")), "/en/")
  assert.ok(!buildTree({ isAr: false, inApp: true, engine: true, stages: [], steps: [] }).some((n) => n.id === "contacts"))
})

test("queue: a place with no child (the open email stays on it); back goes to the chat; not in the tree", () => {
  assert.deepEqual(trail("/ar/queue/", "item=databayt%3Ax"), { parent: "queue", child: null, leaf: null })
  assert.equal(backHref("/en/queue/", q("")), "/en/")
  assert.ok(!buildTree({ isAr: false, inApp: true, engine: true, stages: [], steps: [] }).some((n) => n.id === "queue"))
})

test("notes: the open note is the child, back goes to the list; the meeting room is no place in the tree", () => {
  assert.deepEqual(trail("/ar/notes/"), { parent: "notes", child: null, leaf: null })
  assert.deepEqual(trail("/en/notes/", "f=2026-12-02%20plan.md"), { parent: "notes", child: "2026-12-02 plan.md", leaf: null })
  assert.equal(backHref("/en/notes/", q("f=a.md")), "/en/notes/")
  assert.equal(backHref("/en/notes/", q("")), "/en/")
  assert.deepEqual(trail("/en/meeting/", "uid=x&t=Sync"), { parent: null, child: null, leaf: null })
  assert.equal(backHref("/ar/meeting/", q("uid=x")), "/ar/")
})


test("memory and needs are off the sidebar; memory is a Settings card", () => {
  const tree = buildTree({ isAr: false, inApp: true, engine: true, stages: [], steps: [] })
  assert.ok(!tree.some((n) => n.id === "memory" || n.id === "needs"))
  const mem = tree.find((n) => n.id === "settings")?.children?.find((c) => c.id === "memory")
  assert.equal(mem?.href("en"), "/en/settings/?view=memory")
  assert.deepEqual(trail("/en/settings/", "view=memory"), { parent: "settings", child: "memory", leaf: null })
  assert.ok(!buildTree({ isAr: false, inApp: false, engine: true, stages: [], steps: [] }).find((n) => n.id === "settings")?.children?.some((c) => c.id === "memory"))
  assert.deepEqual(trail("/en/needs/"), { parent: null, child: null, leaf: null })
})
