// node --test src/components/sales/board.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { NOTE_MAX, boardGroups, canEditPhone, cleanNote, groupByStage, guardOf, internationalPhone, rollbackStage, stageOptions, withStage } from "./board.ts"
import { rowCompose } from "./formulas.ts"
import { filterMine, mineDefault, mineOwnerId, ownerForLogin, ownerMap, ownersOf } from "./owners.ts"
import type { Company, CrmRecord, CrmStage, TodayRow } from "./types.ts"

const row = (companyId: string, kind: string, priority: number): TodayRow => ({ kind, companyId, stage: "WARM", whyEn: "", whyAr: "", priority })
const co = (id: string, name: string, stage: string): Company => ({ id, name, stage, ownerId: "", owner: "" })
const owned = (id: string, ownerId: string, owner: string): Company => ({ id, name: "n", stage: "WARM", ownerId, owner })
const rec = (id: string, name: string, stage: string): CrmRecord => ({ id, name, stage, ownerId: "", owner: "", line: "" })
const stg = (id: string, why: CrmStage["why"] = null): CrmStage => ({ id, inSub: true, why })

test("the pipeline groups by the ladder, unknown stages last, names sorted", () => {
  const groups = groupByStage([co("1", "Beta", "PILOT"), co("2", "Alpha", "PILOT"), co("3", "X", "ZETA"), co("4", "Y", "WARM"), co("5", "W", "ALPHA")])
  assert.deepEqual(groups.map((g) => g.stage), ["WARM", "PILOT", "ALPHA", "ZETA"])
  assert.deepEqual(groups[1].companies.map((c) => c.name), ["Alpha", "Beta"])
})

test("a note is trimmed, cut by characters, and blank is none", () => {
  assert.equal(cleanNote("  called  "), "called")
  assert.equal(cleanNote("   "), undefined)
  assert.equal(cleanNote(""), undefined)
  assert.equal(cleanNote("x".repeat(NOTE_MAX + 20))?.length, NOTE_MAX)
  assert.equal([...(cleanNote("س".repeat(NOTE_MAX + 5)) ?? "")].length, NOTE_MAX)
})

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

