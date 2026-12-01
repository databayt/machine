// node --test src/components/shell/nav.test.ts (Node strips the types; no runner dependency).
import assert from "node:assert/strict"
import { test } from "node:test"

import { APP_STAGES, APPS, isApp } from "../apps/registry.ts"
import { CONNECTORS } from "../plugins/registry.ts"
import { backHref, buildTree, MATHEMATICS_CHILDREN, dirOfItem, splitPath, stageCounts, trailOf } from "./nav.ts"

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

test("help and mathematics are places of their own, and back goes home", () => {
  assert.deepEqual(trail("/en/help/"), { parent: "help", child: null, leaf: null })
  assert.deepEqual(trail("/ar/mathematics/"), { parent: "mathematics", child: null, leaf: null })
  assert.equal(backHref("/en/help/", q("")), "/en/")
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

test("settings: General, Model, Agents, Health; the old Config and Engine addresses land in General and Health", () => {
  assert.deepEqual(trail("/en/settings/"), { parent: "settings", child: null, leaf: null })
  assert.equal(trail("/en/settings/", "view=general").child, "general")
  assert.equal(trail("/en/settings/", "view=other").child, null)
  for (const r of ["model", "agents", "health"]) assert.deepEqual(trail(`/en/${r}/`), { parent: "settings", child: r, leaf: null })
  assert.deepEqual(trail("/en/config/"), { parent: "settings", child: "general", leaf: null })
  assert.deepEqual(trail("/en/engine/"), { parent: "settings", child: "health", leaf: null })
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

test("tree: settings is exactly four entries, no setup-stage rows, and root gains Repos", () => {
  const stages = ["identity", "foundation", "agents", "repos", "tools"].map((id) => ({ id, title: null }))
  const input = { isAr: false, inApp: false, engine: false, stages, steps: [] }
  const ids = (n: ReturnType<typeof buildTree>, p: string) => n.find((x) => x.id === p)?.children?.map((c) => c.id)
  assert.deepEqual(ids(buildTree(input), "settings"), ["general"])
  assert.deepEqual(ids(buildTree({ ...input, inApp: true }), "settings"), ["general", "model", "agents", "health"])
  assert.deepEqual(ids(buildTree({ ...input, inApp: true, engine: true }), "settings"), ["general", "model", "agents", "health"])
  assert.deepEqual(ids(buildTree(input), "root"), [".claude", "repos"])
  const repos = buildTree(input).find((x) => x.id === "root")?.children?.find((c) => c.id === "repos")
  assert.equal(repos?.href("ar"), "/ar/root/?dir=repos")
  assert.deepEqual(trail("/en/root/", "dir=repos"), { parent: "root", child: "repos", leaf: null })
})

test("tree: health carries one quiet done/total hint", () => {
  const steps = [{ stage: "a", status: "pass" as const }, { stage: "a", status: "fail" as const }, { stage: "b", status: "skip" as const }]
  const tree = buildTree({ isAr: false, inApp: true, engine: false, stages: [], steps })
  assert.equal(tree.find((x) => x.id === "settings")?.children?.find((c) => c.id === "health")?.hint, "1/2")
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
  assert.equal(back("/en/health/"), "/en/settings/")
  assert.equal(back("/en/config/"), "/en/settings/")
  assert.equal(back("/en/sessions/"), "/en/")
})
