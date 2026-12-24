// node --test src/components/gear/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import type { SettingTab } from "./pure.ts"
import { CRM_RE, panelChoices, GEAR_SOURCES, countedTabs, crmRecord, firstTab, gearPickKey, hasFocus, hiddenSources, initialPicks, isLedgerDoc, jobsFor, parsePlus, parseSettings, shownTabs, tabAmong, tabForSource, tabsFor, usablePlus } from "./pure.ts"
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

// ---- Sales: which tab shows for a sub, a repo and a block (the contract's table, kun#299) ----------------------

const when = (subs: string[] | null, repos: string[] | null, blocks: "any" | string[] | null = null) => ({ subs, repos, blocks })
const ALL3 = ["hogwarts", "mkan", "kun"]
const SALES_RAW = {
  open: "funnel",
  tabs: [
    { id: "funnel", label: L("Funnel"), source: "sales-funnel", when: when(["leads", "deals"], ["hogwarts"]) },
    { id: "wave", label: L("Waves"), source: "sales-wave", when: when(["leads", "deals"], ["hogwarts"]) },
    { id: "today", label: L("Follow up"), source: "sales-today", when: when(["deals"], ["hogwarts"]) },
    { id: "schools", label: L("Schools"), source: "crm-board", when: when(["leads"], ["hogwarts"]) },
    { id: "tenants", label: L("Tenants"), source: "crm-board", when: when(["leads"], ["mkan"]) },
    { id: "businesses", label: L("Businesses"), source: "crm-board", when: when(["leads"], ["kun"]) },
    { id: "board", label: L("Board"), source: "crm-board", when: when(["deals"], ALL3) },
    { id: "due", label: L("Due"), source: "sales-due", when: when(["payments"], ["hogwarts"]) },
    { id: "money", label: L("Board"), source: "crm-board", when: when(["payments"], ["mkan", "kun"]) },
    { id: "pitch", label: L("Pitch"), when: when(["leads", "deals"], null, "any"), groups: [{ key: "pitch", label: L("Pitch"), default: "message", options: [{ value: "message", label: L("Message") }, { value: "demo", label: L("Demo") }] }] },
    { id: "jobs", label: L("Jobs"), source: "sales-jobs", when: when(null, ALL3) },
  ],
  jobs: [
    { key: "funnel", label: L("Replies"), subs: null, repos: ["hogwarts"], confirm: null },
    { key: "sales-weekly", label: L("Next wave"), subs: ["leads"], repos: ["hogwarts"], confirm: L("files a public issue") },
    { key: "mkan-crm-sync-up", label: L("Sync CRM"), subs: null, repos: ["mkan"], confirm: null },
    { key: "sales-sync", label: L("Sync"), subs: null, repos: null, confirm: null },
  ],
}
// What the contract says is on screen, written out by hand (the order on screen = kun's order).
const EXPECT: Record<string, Record<string, string[]>> = {
  leads: { hogwarts: ["funnel", "wave", "schools"], mkan: ["tenants"], kun: ["businesses"] },
  deals: { hogwarts: ["funnel", "wave", "today", "board"], mkan: ["board"], kun: ["board"] },
  payments: { hogwarts: ["due"], mkan: ["money"], kun: ["money"] },
}

test("Sales: every sub x repo shows its tabs, and Jobs everywhere", () => {
  const d = parseSettings(SALES_RAW)!
  for (const [sub, repos] of Object.entries(EXPECT)) {
    for (const [repo, ids] of Object.entries(repos)) {
      assert.deepEqual(tabsFor(d, { sub, repo, block: "" }).map((t) => t.id), [...ids, "jobs"], `${sub}/${repo}, no block`)
    }
  }
})

test("Sales: picking a block adds Pitch to Leads and Deals only, before Jobs", () => {
  const d = parseSettings(SALES_RAW)!
  for (const [sub, repos] of Object.entries(EXPECT)) {
    for (const [repo, ids] of Object.entries(repos)) {
      const withPitch = sub === "payments" ? [...ids, "jobs"] : [...ids, "pitch", "jobs"]
      assert.deepEqual(tabsFor(d, { sub, repo, block: "admission" }).map((t) => t.id), withPitch, `${sub}/${repo}, a block`)
    }
  }
  assert.deepEqual(tabsFor(d, { sub: "deals", repo: "hogwarts", block: "admission" }).map((t) => t.id), ["funnel", "wave", "today", "board", "pitch", "jobs"])
  assert.deepEqual(tabsFor(d, { sub: "leads", repo: "hogwarts", block: "admission" }).map((t) => t.id), ["funnel", "wave", "schools", "pitch", "jobs"])
})

test("a repo that is in no list hides its tabs; a list of blocks wants one of them", () => {
  const d = parseSettings(SALES_RAW)!
  assert.deepEqual(tabsFor(d, { sub: "deals", repo: "codebase", block: "" }).map((t) => t.id), [], "no repo of the table: nothing")
  const only = parseSettings({ tabs: [{ id: "a", source: "crm", when: { blocks: ["admission"] } }] })!
  assert.equal(tabsFor(only, { sub: "", repo: "r", block: "admission" }).length, 1)
  assert.equal(tabsFor(only, { sub: "", repo: "r", block: "fees" }).length, 0)
  assert.equal(tabsFor(only, { sub: "", repo: "r", block: "" }).length, 0)
})

test("a department with no sub picked (All of it) is not narrowed by a tab's subs", () => {
  const d = parseSettings(SALES_RAW)!
  assert.equal(tabsFor(d, { sub: "", repo: "mkan", block: "" }).map((t) => t.id).join(), "tenants,board,money,jobs")
})

test("a document without `when` is unchanged, and has no jobs", () => {
  const d = parseSettings(RAW)!
  assert.deepEqual(tabsFor(d, { sub: "anything", repo: "r", block: "b" }).map((t) => t.id), d.tabs.map((t) => t.id))
  assert.deepEqual(d.tabs.map((t) => t.when), [null, null, null, null, null])
  assert.deepEqual(d.jobs, [])
  assert.deepEqual(jobsFor(d, { sub: "deals", repo: "hogwarts" }), [])
  // An empty or empty-listed `when` is no condition either.
  const e = parseSettings({ tabs: [{ id: "a", source: "crm", when: {} }, { id: "b", source: "crm", when: { subs: "x" } }] })!
  assert.deepEqual(e.tabs.map((t) => t.when), [null, null])
})

test("jobs: narrowed by sub and repo (null = any), in kun's order", () => {
  const d = parseSettings(SALES_RAW)!
  assert.deepEqual(jobsFor(d, { sub: "deals", repo: "hogwarts" }).map((j) => j.key), ["funnel", "sales-sync"])
  assert.deepEqual(jobsFor(d, { sub: "leads", repo: "hogwarts" }).map((j) => j.key), ["funnel", "sales-weekly", "sales-sync"])
  assert.deepEqual(jobsFor(d, { sub: "leads", repo: "mkan" }).map((j) => j.key), ["mkan-crm-sync-up", "sales-sync"])
  assert.equal(jobsFor(d, { sub: "leads", repo: "hogwarts" })[1].confirm?.en, "files a public issue")
})

test("the default sub: only Deals/hogwarts tabs (the Funnel first) open on a fresh start", () => {
  const d = parseSettings(SALES_RAW)!
  const sel = { sub: "deals", repo: "hogwarts", block: "" }
  const shown = { ...d, tabs: tabsFor(d, sel) }
  assert.equal(tabAmong(shown, null), "funnel")
  assert.equal(tabAmong(shown, "today"), "today", "the remembered tab, while visible")
})

test("the open tab that disappears: `open` when visible, else the first visible", () => {
  const d = parseSettings(SALES_RAW)!
  // Left on Follow up (deals/hogwarts), then switched to Leads: it is gone, so `open` (the Funnel) opens.
  const leads = { ...d, tabs: tabsFor(d, { sub: "leads", repo: "hogwarts", block: "" }) }
  assert.equal(tabAmong(leads, "today"), "funnel")
  // The named `open` is among the visible ones: it wins over the first.
  const named = { ...d, open: "board", tabs: tabsFor(d, { sub: "deals", repo: "hogwarts", block: "" }) }
  assert.equal(tabAmong(named, "gone"), "board")
})

test("choices follow their tab: a tab that goes takes its picks, nothing is composed with none visible", () => {
  const d = parseSettings(SALES_RAW)!
  const withBlock = { ...d, tabs: tabsFor(d, { sub: "deals", repo: "hogwarts", block: "admission" }) }
  assert.deepEqual(initialPicks(withBlock, false, { pitch: "demo" }), { pitch: "demo" })
  const noBlock = { ...d, tabs: tabsFor(d, { sub: "deals", repo: "hogwarts", block: "" }) }
  assert.deepEqual(initialPicks(noBlock, false, { pitch: "demo" }), {}, "Pitch is not on screen: no pick, so no compose")
  // On screen but not open: the round button must not start a pitch from the Board or Jobs tab.
  assert.deepEqual(initialPicks({ ...withBlock, tabs: countedTabs(withBlock.tabs, "board") }, false, { pitch: "demo" }), {})
  assert.deepEqual(initialPicks({ ...withBlock, tabs: countedTabs(withBlock.tabs, "pitch") }, false, { pitch: "demo" }), { pitch: "demo" })
  // The pick is remembered: the tab comes back with its choice.
  assert.deepEqual(initialPicks(withBlock, false, { pitch: "demo" }), { pitch: "demo" })
})

test("the new sources are drawn; an unknown one is still hidden", () => {
  const d = parseSettings(SALES_RAW)!
  assert.deepEqual(hiddenSources(d), [])
  assert.ok(shownTabs(d).some((t) => t.source === "sales-due"))
  assert.ok(shownTabs(d).some((t) => t.source === "crm-board"))
  assert.ok(shownTabs(d).some((t) => t.source === "sales-jobs"))
})

test("the video network is a source the panel knows (an older app hides the tab)", () => {
  assert.ok(GEAR_SOURCES.includes("network"))
})

test("the outreach line and the chats are sources the panel draws", () => {
  assert.ok(GEAR_SOURCES.includes("sales-line"))
  assert.ok(GEAR_SOURCES.includes("sales-chats"))
})

test("a Jobs tab shows only when the selection has a job", () => {
  const doc = {
    tabs: [
      { id: "issues", label: L("Issues"), source: "dept-issues", groups: [] },
      { id: "jobs", label: L("Jobs"), source: "team-jobs", groups: [] },
    ],
    jobs: [{ key: "k", label: L("K"), subs: ["infra"], repos: null, confirm: null }],
  }
  const ids = (sub: string) => tabsFor(doc, { sub, repo: "kun", block: "" }).map((t) => t.id)
  assert.deepEqual(ids("infra"), ["issues", "jobs"])
  assert.deepEqual(ids("web"), ["issues"])
})

test("every support view, the issues and the jobs are drawn by the generic panel", () => {
  for (const s of ["support-panel", "support-open", "support-knowledge", "support-trial", "support-jobs", "dept-issues", "team-jobs"]) assert.ok(GEAR_SOURCES.includes(s), s)
})

test("countedTabs: a tab conditioned on the sub or repo counts whenever it fits; only a block-conditioned one waits", () => {
  const tab = (id: string, when: SettingTab["when"]): SettingTab => ({ id, label: { en: id, ar: id }, source: null, groups: [], when: when ?? null })
  const tabs = [tab("plain", null), tab("post", { subs: ["social"], repos: null, blocks: null }), tab("pitch", { subs: null, repos: null, blocks: "any" }), tab("hog", { subs: null, repos: ["hogwarts"], blocks: null })]
  const ids = (open: string | null, sel?: { sub: string; repo: string; block: string }) => countedTabs(tabs, open, sel).map((t) => t.id)
  assert.deepEqual(ids("plain", { sub: "social", repo: "hogwarts", block: "" }), ["plain", "post", "hog"])
  assert.deepEqual(ids("plain", { sub: "content", repo: "hogwarts", block: "" }), ["plain", "hog"], "another sub: Post does not fit")
  assert.deepEqual(ids("plain", { sub: "social", repo: "mkan", block: "" }), ["plain", "post"], "another repo")
  assert.deepEqual(ids("pitch", { sub: "social", repo: "hogwarts", block: "x" }), ["plain", "post", "pitch", "hog"], "the open block tab counts")
  assert.deepEqual(ids("plain"), ["plain", "post", "hog"], "no selection: the open tab rule plus the non-block ones")
})

test("panelChoices: the Post picks go with the request; a formula or no pick adds nothing", () => {
  const c = { formula: null, picks: { brand: "Mkan", channel: "Facebook", format: "reel" }, sentence: { en: "Mkan · Facebook · Reel", ar: "مكان · فيسبوك · ريل" } }
  assert.equal(panelChoices(c, false), "\n\n## Panel choices\n- Mkan · Facebook · Reel\n- brand: Mkan, channel: Facebook, format: reel")
  assert.match(panelChoices(c, true), /مكان · فيسبوك · ريل/)
  assert.equal(panelChoices({ ...c, formula: "marketing.draft.write" }, false), "")
  assert.equal(panelChoices({ ...c, picks: {} }, false), "")
  assert.equal(panelChoices(null, false), "")
})

test("a document marked bundled keeps its tabs and says why; one that is not carries no mark", () => {
  const doc = parseSettings({ ...RAW, bundled: true, bundledReason: "kun answered 502" })!
  assert.equal(doc.bundled, true)
  assert.equal(doc.bundledReason, "kun answered 502")
  assert.ok(doc.tabs.length > 0)
  assert.equal(parseSettings({ ...RAW, bundled: true })!.bundledReason, undefined)
  assert.equal(parseSettings(RAW)!.bundled, undefined)
  assert.equal(parseSettings({ ...RAW, bundled: "yes" })!.bundled, undefined)
})

test("the three new Sales tabs are sources the gear can draw", () => {
  for (const s of ["sales-out", "sales-new", "sales-words"]) assert.ok(GEAR_SOURCES.includes(s), s)
})

test("the Mkan tabs are sources the gear draws", () => {
  for (const s of ["repo-loop", "repo-tools"]) assert.ok(GEAR_SOURCES.includes(s), s)
  for (const s of ["mkan-homes", "mkan-posts", "mkan-jobs"]) assert.ok(GEAR_SOURCES.includes(s), s)
})
