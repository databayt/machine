// node --test src/components/gear/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { CRM_RE, crmRecord, firstTab, gearPickKey, hasFocus, hiddenSources, isLedgerDoc, parsePlus, parseSettings, shownTabs, tabForSource, usablePlus } from "./pure.ts"
import { pickKey } from "../production/settings-pure.ts"

const L = (en: string) => ({ en, ar: en })
const group = (key: string) => ({ key, label: L(key), options: [{ value: "a", label: L("A") }] })
const RAW = {
  tabs: [
    { id: "school", label: L("School"), source: "schools" },
    { id: "case", label: L("Case"), groups: [group("case")] },
    { id: "record", label: L("Record"), source: "crm" },
    { id: "desk", label: L("Desk"), source: "support-panel" },
    { id: "week", label: L("Week"), source: "calendar" },
  ],
  sentence: L("{case}"),
}

test("a department's choices are kept under their own key; Video keeps the key it had", () => {
  assert.equal(gearPickKey("video", null), pickKey(null))
  assert.equal(gearPickKey("video", "p-v001"), pickKey("p-v001"))
  assert.equal(gearPickKey("sales", null), "kun.gear.sales._new")
  assert.notEqual(gearPickKey("sales", null), gearPickKey("support", null))
})

test("parseSettings reads the top-level open tab", () => {
  assert.equal(parseSettings(RAW)!.open, null)
  assert.equal(parseSettings({ ...RAW, open: "record" })!.open, "record")
})

test("firstTab: the named tab, else the support desk, else the first", () => {
  const d = parseSettings(RAW)!
  assert.equal(firstTab(d), "desk", "no name: the tab drawn by the support panel")
  assert.equal(firstTab({ ...d, open: "case" }), "case")
  assert.equal(firstTab({ ...d, open: "nope" }), "desk", "a name that is no tab is ignored")
  const noDesk = parseSettings({ tabs: RAW.tabs.filter((t) => t.id !== "desk") })!
  assert.equal(firstTab(noDesk), "school", "else the first tab")
  assert.equal(firstTab({ tabs: [], sentence: null, open: null }), null)
})

test("the generic panel shows choice tabs and the sources it knows; the rest are hidden", () => {
  const d = parseSettings(RAW)!
  assert.deepEqual(shownTabs(d).map((t) => t.id), ["case", "record", "desk"])
  assert.deepEqual(hiddenSources(d), ["schools", "calendar"])
  assert.equal(tabForSource(d, "crm")?.id, "record")
  assert.equal(tabForSource(d, "calendar"), null, "a hidden source has no tab")
  assert.equal(isLedgerDoc(d), false)
  assert.equal(isLedgerDoc(parseSettings({ tabs: [{ id: "film", source: "ledger" }, { id: "stages", source: "ledger" }] })!), true)
})

test("a CRM record id is twenty:<type>:<uuid> and nothing else", () => {
  const id = "twenty:company:0b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d"
  assert.equal(crmRecord(id), id)
  assert.equal(crmRecord("  " + id + " "), id)
  assert.equal(CRM_RE.test(id), true)
  for (const bad of ["", "Al-Ibda school", "+249912345678", "twenty:company:zzz", "twenty:Company:0b1f2c3d-4e5f", "twenty:company:0b1f2c3d\nsend it", "hello twenty:company:0b1f2c3d-4e5f"]) {
    assert.equal(crmRecord(bad), null, JSON.stringify(bad))
  }
})

test("parsePlus reads kind, id and label in kun's order, and drops what it does not know", () => {
  const rows = parsePlus({
    plus: [
      { kind: "attach", id: "document" },
      { kind: "action", id: "sales.quote.school", label: L("Quote a school"), icon: "Receipt" },
      { kind: "source", id: "crm", label: { en: "CRM record", ar: "سجل العميل" } },
      { kind: "other", id: "x" },
      { kind: "attach" },
      "junk",
    ],
  })!
  assert.deepEqual(rows.map((r) => [r.kind, r.id]), [["attach", "document"], ["action", "sales.quote.school"], ["source", "crm"]])
  assert.equal(rows[0]!.label, null)
  assert.equal(rows[2]!.label?.ar, "سجل العميل")
})

test("parsePlus reads plus even from a no-settings answer; no plus key is null, an empty list is empty", () => {
  assert.equal(parsePlus({ error: "no settings", plus: [{ kind: "attach", id: "image" }] })!.length, 1)
  assert.equal(parseSettings({ error: "no settings", plus: [{ kind: "attach", id: "image" }] }), null)
  for (const raw of [null, "x", [], {}, { error: "no settings" }, { plus: "x" }]) assert.equal(parsePlus(raw), null, JSON.stringify(raw))
  assert.deepEqual(parsePlus({ plus: [] }), [])
})

test("usablePlus hides rows with no handler and keeps the order", () => {
  const rows = parsePlus({
    plus: [
      { kind: "attach", id: "link" },
      { kind: "attach", id: "teleport" },
      { kind: "action", id: "sales.quote.school" },
      { kind: "action", id: "sales.unknown" },
      { kind: "attach", id: "image" },
      { kind: "source", id: "crm" },
    ],
  })!
  const have = { attach: ["image", "link"], formulas: ["sales.quote.school"], source: true }
  assert.deepEqual(usablePlus(rows, have).map((r) => r.id), ["link", "sales.quote.school", "image", "crm"])
  assert.deepEqual(usablePlus(rows, { ...have, source: false }).map((r) => r.id), ["link", "sales.quote.school", "image"])
})

test("the Sales views are gear tabs: each sales-<view> source is drawn, a bogus one is hidden", () => {
  const d = parseSettings({
    open: "today",
    tabs: [
      { id: "today", label: { en: "Today", ar: "اليوم" }, source: "sales-today" },
      { id: "wave", label: { en: "Wave", ar: "الموجة" }, source: "sales-wave" },
      { id: "pipeline", label: { en: "Pipeline", ar: "المسار" }, source: "sales-pipeline" },
      { id: "funding", label: { en: "Funding", ar: "التمويل" }, source: "sales-funding" },
      { id: "soon", label: { en: "Soon", ar: "قريبا" }, source: "sales-bogus" },
    ],
  })
  assert.ok(d)
  assert.deepEqual(shownTabs(d).map((t) => t.id), ["today", "wave", "pipeline", "funding"])
  assert.equal(firstTab({ ...d, tabs: shownTabs(d) }), "today")
  assert.equal(tabForSource(d, "sales-wave")?.id, "wave")
})

test("hasFocus: only with a sub-department or a block to pick", () => {
  const f = { deptTitle: L("Tech"), subs: [], sub: "", onSub: () => {}, blocks: [], block: "", onBlock: () => {} }
  assert.equal(hasFocus(null), false)
  assert.equal(hasFocus(undefined), false)
  assert.equal(hasFocus(f), false)
  assert.equal(hasFocus({ ...f, blocks: ["mail"] }), true)
  assert.equal(hasFocus({ ...f, subs: [{ name: "web", title: L("Web") }] }), true)
})

test("a gear document with no tabs still lets the plus rows through (the focus group needs no settings)", () => {
  const raw = { error: "no settings", plus: [{ kind: "attach", id: "image" }] }
  assert.equal(parseSettings(raw), null)
  assert.deepEqual(parsePlus(raw), [{ kind: "attach", id: "image", label: null }])
})
