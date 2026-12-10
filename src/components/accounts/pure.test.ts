// node --test src/components/accounts/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { brandTarget, buildView, groupBy, itemHref, pickTarget, rankOf, stateOf, targetLabel, targetsOf, toneOf } from "./pure.ts"
import type { AccountRow, RecipeRow } from "./types.ts"

const row = (service: string, over: Partial<AccountRow> = {}): AccountRow => ({
  service, recipe: service, title: service, category: "cloud", state: "ok", keysPresent: 0, keysTotal: 0, renewAt: null, ...over,
})
const recipe = (id: string, over: Partial<RecipeRow> = {}): RecipeRow => ({ id, title: id, category: "cloud", cost: "free", owners: ["org"], ...over })

test("tone: one colour per state, gray for what is not known", () => {
  assert.deepEqual(["ok", "missing", "expiring", "unrecorded", "unknown", "x"].map(toneOf), ["green", "red", "amber", "blue", "gray", "gray"])
  assert.ok(rankOf("missing") < rankOf("expiring") && rankOf("expiring") < rankOf("ok") && rankOf("zzz") < rankOf("ok"))
})

test("groups: known categories in the screen's order, other ones after, `other` last", () => {
  const g = groupBy(["a", "b", "c", "d", "e"], (x) => ({ a: "ai", b: "mail", c: "weird", d: null, e: "code" })[x as "a"] ?? null)
  assert.deepEqual(g.map((x) => x.category), ["mail", "code", "ai", "weird", "other"])
})

test("view: ledger rows by category with what needs a look first; unrecorded CLIs join them; the rest is the catalog", () => {
  const rows = [row("a", { state: "ok" }), row("b", { state: "missing", category: "ai" }), row("c", { state: "expiring" }), row("orphan", { recipe: null, title: null, category: null })]
  const recipes = [recipe("a"), recipe("b", { category: "ai" }), recipe("c"), recipe("gadget", { title: "Gadget" }), recipe("zed", { category: "mail" })]
  const v = buildView(rows, ["gadget"], recipes)
  assert.deepEqual(v.accounts.map((g) => [g.category, g.items.map((e) => `${e.label}:${e.state}`)]), [
    ["cloud", ["c:expiring", "Gadget:unrecorded", "a:ok"]],
    ["ai", ["b:missing"]],
    ["other", ["orphan:ok"]],
  ])
  assert.equal(v.accounts[2].items[0].recipe, null)
  assert.equal(buildView([row("tiktok-mkan", { recipe: "tiktok", title: "TikTok" })], [], []).accounts[0].items[0].sub, "TikTok")
  assert.deepEqual(v.catalog.map((g) => [g.category, g.items.map((r) => r.id)]), [["mail", ["zed"]]])
})

test("a recipe with two rows (two brands) is one account kind, not a catalog entry", () => {
  const v = buildView([row("tiktok-a", { recipe: "tiktok" }), row("tiktok-b", { recipe: "tiktok", state: "missing" })], [], [recipe("tiktok")])
  assert.equal(v.catalog.length, 0)
  assert.equal(v.accounts[0].items.length, 2)
  assert.equal(stateOf("tiktok", [row("a", { recipe: "tiktok" }), row("b", { recipe: "tiktok", state: "missing" })], []), "missing")
  assert.equal(stateOf("x", [], ["x"]), "unrecorded")
  assert.equal(stateOf("x", [], []), null)
})

test("targets: org and person as the recipe lists them, a brand once per brand of the entity", () => {
  const brands = [{ id: "rocket", name: "Rocket" }, { id: "kun", name: "" }]
  assert.deepEqual(targetsOf(["person", "org"], brands), ["org", "person"])
  assert.deepEqual(targetsOf(["brand"], brands), ["brand:rocket", "brand:kun"])
  assert.deepEqual(targetsOf(["brand"], []), [])
  assert.equal(pickTarget("person", ["org", "person"]), "person")
  assert.equal(pickTarget("brand:x", ["org", "person"]), "org")
  assert.equal(pickTarget(null, []), null)
  assert.equal(targetLabel("brand:rocket", brands, false), "Rocket")
  assert.equal(targetLabel("brand:kun", brands, false), "kun")
  assert.equal(targetLabel("org", brands, true), "المؤسسة")
})

test("href: the recipe and the owner ride on the query", () => {
  assert.equal(itemHref("en", "github"), "/en/accounts/?item=github")
  assert.equal(itemHref("ar", "tiktok", "brand:mkan"), "/ar/accounts/?item=tiktok&for=brand%3Amkan")
})

test("a brand's row opens that brand's plan, not the recipe's first owner", () => {
  const brands = [{ id: "mkan", name: "Mkan" }]
  assert.equal(brandTarget("tiktok-mkan", "tiktok", brands), "brand:mkan")
  assert.equal(brandTarget("tiktok-other", "tiktok", brands), null)
  assert.equal(brandTarget("tiktok", "tiktok", brands), null)
  assert.equal(brandTarget("tiktok-mkan", null, brands), null)
  const v = buildView([row("tiktok-mkan", { recipe: "tiktok" })], [], [recipe("tiktok", { owners: ["brand"] })], brands)
  assert.equal(v.accounts[0].items[0].target, "brand:mkan")
})
