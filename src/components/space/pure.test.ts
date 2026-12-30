// node --test src/components/space/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { buildTree, SETTINGS_CHILDREN, trailOf } from "../shell/nav.ts"
import { draft, ownSettings, ownTree, pack, sameAreas, startAreas, unpack, withKind } from "./pure.ts"
import type { Space } from "./types.ts"

const bakery: Space = { on: true, kind: "company", name: "Nour Bakery", about: "Bread", rules: "Be short", folder: "/Users/nour/Bakery", areas: [{ id: "my-4", name: "Orders", about: "Daily", starters: ["List today's orders"] }] }

test("a shared file carries the words and neither the folder nor an id", () => {
  const text = pack(bakery)
  assert.ok(!text.includes("/Users/nour") && !text.includes("my-4"))
  const got = unpack(text, null)
  assert.deepEqual(got, { ...bakery, folder: "", areas: [{ ...bakery.areas[0], id: "" }] })
})

test("opening a file keeps this computer's folder and the ids of the areas it already has", () => {
  const mine: Space = { ...bakery, name: "Old", folder: "/Users/ali/Work" }
  const got = unpack(pack({ ...bakery, areas: [...bakery.areas, { id: "", name: "Shop", about: "", starters: [] }] }), mine)
  assert.equal(got?.folder, "/Users/ali/Work")
  assert.equal(got?.name, "Nour Bakery")
  assert.deepEqual(got?.areas.map((a) => a.id), ["my-4", ""])
})

test("anything else is not a shared file", () => {
  for (const t of ["", "[]", "null", "{}", '{"format":"kun-setup","version":2,"areas":[]}', '{"format":"kun-setup","version":1}']) assert.equal(unpack(t, null), null)
  // Odd values inside a real one read as empty: Rust checks them again on save.
  assert.deepEqual(unpack('{"format":"kun-setup","version":1,"name":5,"areas":[null,{"name":"A","starters":[1,"x"]}]}', null)?.areas.map((a) => [a.name, a.starters]), [["", []], ["A", ["x"]]])
})

test("untouched areas follow the kind, written ones stay", () => {
  assert.deepEqual(withKind(draft("person", false), "company", false).areas, startAreas("company", false))
  // Drafted in English, then the language changed.
  assert.deepEqual(withKind(draft("person", false), "company", true).areas, startAreas("company", true))
  assert.deepEqual(withKind(bakery, "person", false).areas, bakery.areas)
})

test("an own space shows none of databayt's places", () => {
  const tree = buildTree({ isAr: false, inApp: true, engine: true, stages: [], steps: [] })
  assert.equal(ownTree(tree, false), tree)
  const own = ownTree(tree, true)
  assert.deepEqual(own.map((n) => n.id), ["sessions", "terminal", "plugins", "settings"])
  const ids = own.at(-1)!.children!.map((c) => c.id)
  assert.ok(ids.includes("space") && ids.includes("general"))
  for (const id of ["mail", "delivery", "engine", "jobs", "accounts"]) assert.ok(!ids.includes(id), id)
  assert.deepEqual(ownSettings(SETTINGS_CHILDREN, true).map((c) => c.id), ids)
})

test("the page is a child of Settings", () => {
  assert.deepEqual(trailOf("/en/space/", new URLSearchParams()), { parent: "settings", child: "space", leaf: null })
})

test("a changed list of areas asks for a restart, changed instructions do not", () => {
  const one = bakery.areas[0]
  assert.ok(sameAreas(bakery, { ...bakery, rules: "Longer", areas: [{ ...one, about: "Weekly" }, { id: "", name: " ", about: "", starters: [] }] }))
  for (const areas of [[], [{ ...one, name: "Sales" }], [{ ...one, starters: [] }], [one, { id: "", name: "Shop", about: "", starters: [] }]]) assert.ok(!sameAreas(bakery, { ...bakery, areas }))
})
