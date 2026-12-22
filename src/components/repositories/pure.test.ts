// node --test src/components/repositories/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { fromRepo, withReferences } from "../chat/attach.ts"
import { byGroup } from "./config.ts"
import { parsePicked, togglePick, type PickedRepo } from "./pure.ts"

const hog: PickedRepo = { key: "databayt/hogwarts", title: "databayt/hogwarts", url: "https://github.com/databayt/hogwarts", local: "/r/hogwarts" }
const ui: PickedRepo = { key: "shadcn-ui/ui", title: "shadcn-ui/ui", url: "https://github.com/shadcn-ui/ui" }

test("a click picks, a second click unpicks, and many can be picked", () => {
  const one = togglePick([], hog)
  assert.deepEqual(one, [hog])
  assert.deepEqual(togglePick(one, ui), [hog, ui])
  assert.deepEqual(togglePick([hog, ui], hog), [ui])
})

test("storage is read defensively: garbage, wrong shapes and duplicates", () => {
  assert.deepEqual(parsePicked(null), [])
  assert.deepEqual(parsePicked("{nope"), [])
  assert.deepEqual(parsePicked('{"a":1}'), [])
  assert.deepEqual(parsePicked(JSON.stringify([hog, hog, { key: 1 }, null, ui])), [hog, ui])
})

test("a picked repo becomes a reference: its address, and its folder when cloned", () => {
  assert.deepEqual(fromRepo(ui), { key: "repo:shadcn-ui/ui", kind: "repo", title: "shadcn-ui/ui", ref: "https://github.com/shadcn-ui/ui" })
  assert.equal(fromRepo(hog).ref, "https://github.com/databayt/hogwarts (local: /r/hogwarts)")
  const out = withReferences("hi", [hog, ui].map(fromRepo))
  assert.ok(out.startsWith("hi\n\nمراجع / References:\n- databayt/hogwarts — https://github.com/databayt/hogwarts (local: /r/hogwarts)\n"))
  assert.ok(out.endsWith("- shadcn-ui/ui — https://github.com/shadcn-ui/ui"))
})

test("a product stands on the same shelf as the repos, after them", () => {
  const shelves = byGroup([{ group: "computer", repo: "a/b" }, { group: "agents", repo: "c/d" }, { group: "computer", name: "p" }])
  assert.deepEqual(shelves.map((s) => s.items.length), [2, 1])
  assert.deepEqual(shelves[0]?.items[1], { group: "computer", name: "p" })
})
