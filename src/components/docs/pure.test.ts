import assert from "node:assert/strict"
import { test } from "node:test"

import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { childrenOf, depthOf, pathOf, PAGES } from "./config.ts"
import type { Block, FlowStep } from "./config.ts"
import { DEFAULTS, MODELS, type Live, type ModelId } from "./models.ts"
import { CHAT_CHART } from "./stations/chat-chart.ts"
import { CHAT_DETAIL } from "./stations/chat-detail.ts"

test("every guide page has an id, both languages, and something to read", () => {
  const ids = new Set<string>()
  for (const p of PAGES) {
    assert.ok(!ids.has(p.id), `duplicate id ${p.id}`)
    ids.add(p.id)
    for (const t of [p.title, p.lead, ...blocksOf(p).flatMap((b) => [...(b.head ? [b.head] : []), ...(b.lines ?? []), ...(b.items ?? [])]), ...blocksOf(p).flatMap((b) => (b.picker ?? []).flatMap((c) => [c.title, c.lead]))]) {
      assert.ok(t.en.trim() && t.ar.trim(), `${p.id}: a text is missing a language`)
      assert.match(t.ar, /[؀-ۿ]/, `${p.id}: the Arabic is not Arabic: ${t.ar}`)
    }
    assert.ok(p.blocks.length > 0 || p.view, `${p.id}: nothing to show`)
  }
  // The orderchain and its stations come first; then the folders, in the order of the app's own menu.
  const stations = ["order-doors", "order-gate", "order-prompt", "order-gabriel", "order-department", "order-steps", "order-ledger"]
  assert.equal([...ids][0], "order")
  assert.deepEqual([...ids].filter((id) => stations.includes(id)), stations)
})

test("the seven stations of the orderchain are complete pages under the chain", () => {
  const stations = PAGES.filter((p) => p.parent === "order")
  assert.equal(stations.length, 7)
  assert.equal(new Set(stations.map((p) => p.id)).size, 7)
  for (const p of stations) {
    assert.ok(PAGES.some((q) => q.id === p.parent), `${p.id}: parent page is missing`)
    assert.ok(p.blocks.length > 0, `${p.id}: no blocks`)
    const texts = [p.title, p.lead, ...p.blocks.flatMap((b) => [...(b.head ? [b.head] : []), ...(b.lines ?? []), ...(b.items ?? [])])]
    for (const t of texts) {
      assert.ok(t.en.trim(), `${p.id}: an English text is empty`)
      assert.ok(t.ar.trim(), `${p.id}: an Arabic text is empty`)
    }
  }
})

test("every parent names an existing page, depth stays within 5, and a page follows its parent", () => {
  PAGES.forEach((p, i) => {
    if (p.parent) {
      const at = PAGES.findIndex((q) => q.id === p.parent)
      assert.ok(at >= 0, `${p.id}: parent ${p.parent} does not exist`)
      assert.ok(at < i, `${p.id}: comes before its parent ${p.parent}`)
    }
    assert.ok(depthOf(p, PAGES) <= 5, `${p.id}: deeper than 5`)
  })
  assert.equal(depthOf(PAGES.find((p) => p.id === "order")!, PAGES), 0)
  assert.equal(depthOf(PAGES.find((p) => p.id === "order-gate")!, PAGES), 1)
  assert.deepEqual(childrenOf("order", PAGES).map((p) => p.id), ["order-doors", "order-gate", "order-prompt", "order-gabriel", "order-department", "order-steps", "order-ledger"])
})

const SRC = join(import.meta.dirname, "..")
/** A page's blocks, with what every choice of a select draws: the house rules hold behind a select too. */
const blocksOf = (p: { blocks: Block[] }): Block[] => p.blocks.flatMap((b) => [b, ...(b.picker ?? []).flatMap((c) => blocksOf(c))])
/** Every sequence of steps a block draws: its chart, or the parts of a long one. */
const flowsOf = (b: Block): FlowStep[][] => [...(b.flow ? [b.flow] : []), ...(b.phases ?? []).map((p) => p.steps)]
/** Every code reference in the guide: flow steps (through their branches) and track rows. */
function codes(): { page: string; code: string }[] {
  const out: { page: string; code: string }[] = []
  const walk = (page: string, steps: FlowStep[]) => {
    for (const s of steps) {
      if (s.code) out.push({ page, code: s.code })
      for (const b of s.branches ?? []) walk(page, b.steps)
    }
  }
  for (const p of PAGES) for (const b of blocksOf(p)) {
    for (const f of flowsOf(b)) walk(p.id, f)
    for (const r of b.track ?? []) out.push({ page: p.id, code: r.code })
  }
  return out
}

/** A reference is an issue like kun#269, or "<path> <name>" with the name in that file. */
function checkCode(page: string, code: string) {
  if (/^[\w.-]+#\d+$/.test(code)) return
  const m = code.match(/^(\S+) ([A-Za-z_$][\w$]*)$/)
  assert.ok(m, `${page}: bad code reference "${code}"`)
  const file = join(SRC, m[1])
  assert.ok(existsSync(file), `${page}: ${m[1]} is not a file under src/components`)
  assert.ok(new RegExp(`\\b${m[2].replace(/\$/g, "\\$")}\\b`).test(readFileSync(file, "utf8")), `${page}: ${m[2]} is not in ${m[1]}`)
}

test("every code reference is an issue like kun#269, or '<path> <name>' with the name in that file", () => {
  for (const { page, code } of codes()) checkCode(page, code)
})

/** Every flowchart with details: the Chat chart and the pages of the Support line. A chart's block hands its details to the flowchart. */
const charted = () => PAGES.flatMap((p) => p.blocks.filter((b) => b.phases && b.details).map((b) => ({ page: p.id, phases: b.phases!, details: b.details! })))

test("every card of a chart with details has one in both languages, none is left over, and what it cites exists", () => {
  const both = (key: string, t: { en: string; ar: string }) => {
    assert.ok(t.en.trim() && t.ar.trim(), `${key}: a text is missing a language`)
    assert.match(t.ar, /[؀-ۿ]/, `${key}: the Arabic is not Arabic: ${t.ar}`)
    assert.ok(!/[\u2014\u2013]/.test(t.en), `${key}: no dashes in the English: ${t.en}`)
  }
  const sets = charted()
  assert.ok(sets.some((c) => c.page === "order-doors-chat") && sets.some((c) => c.page === "support-line-doors"))
  for (const { page, phases, details } of sets) {
    const cards: FlowStep[] = []
    const walk = (steps: FlowStep[]) => {
      for (const s of steps) {
        cards.push(s)
        for (const b of s.branches ?? []) walk(b.steps)
      }
    }
    for (const p of phases) walk(p.steps)
    const texts = cards.map((c) => c.text.en)
    assert.equal(new Set(texts).size, texts.length, `${page}: two cards share their English text, so one key cannot tell them apart`)
    for (const c of cards) {
      const d = details[c.text.en]
      assert.ok(d, `${page}: no detail for the card "${c.text.en}"`)
      both(c.text.en, d.why)
      both(c.text.en, d.fails)
      if (c.kind === "ask") assert.ok(d.does, `${c.text.en}: a question says what it decides`)
      if (d.does) both(c.text.en, d.does)
      for (const code of d.refs?.code ?? []) checkCode(c.text.en, code)
      for (const i of d.refs?.issues ?? []) assert.match(i, /^(?:[\w.-]+#\d+|D-\d{8}-[\w-]+)$/, `${c.text.en}: bad issue or decision id ${i}`)
      if (d.refs?.page) assert.ok(PAGES.some((p) => p.id === d.refs!.page), `${c.text.en}: no page ${d.refs.page}`)
    }
    for (const key of Object.keys(details)) assert.ok(texts.includes(key), `${page}: a detail for "${key}" has no card`)
  }
  assert.equal(PAGES.find((p) => p.id === "order-doors-chat")!.blocks.find((b) => b.phases)!.details, CHAT_DETAIL)
})

test("the Support line: eight stations in order, then the MCP and the four parts, each page a chart with details", () => {
  const ids = childrenOf("support-line", PAGES).map((p) => p.id)
  assert.deepEqual(ids, ["doors", "inbox", "triage", "diagnose", "draft", "send", "knowledge", "ledger", "mcp", "subs"].map((s) => `support-line-${s}`))
  // The Support line comes right after the orderchain's stations and the Compute folder (databayt/machine#235).
  assert.equal(PAGES.findIndex((p) => p.id === "support-line"), PAGES.map((p) => p.id.startsWith("order") || p.id === "compute" || p.id.startsWith("compute-")).lastIndexOf(true) + 1)
  for (const id of ids) {
    const page = PAGES.find((p) => p.id === id)!
    const b = page.blocks[0]
    assert.ok(b.phases && b.details, `${id}: opens with a chart that has dialogs`)
    assert.ok(b.phases!.length >= 2, `${id}: at least two parts`)
  }
  // The subs page lists the four parts, in the order of the department page, which lists the same four.
  const subs = PAGES.find((p) => p.id === "support-line-subs")!.blocks[0].phases!.map((p) => p.head.en.replace(/^\d+\.\s*/, "").toLowerCase())
  assert.deepEqual(subs, ["desk", "knowledge", "incidents", "success"])
  assert.deepEqual(PAGES.find((p) => p.id === "support-line-subs")!.blocks[0].phases!.map((p, i) => p.head.en.startsWith(`${i + 1}.`)), [true, true, true, true])
  const dept = PAGES.find((p) => p.id === "order-department-support")!.blocks[0].cards!.slice(0, 4).map((c) => c.page.replace("order-department-support-", ""))
  assert.deepEqual(subs, dept)
  assert.deepEqual(childrenOf("order-department-support", PAGES).filter((p) => childrenOf(p.id, PAGES).length > 0).map((p) => p.id.replace("order-department-support-", "")), dept)
})

test("the Social and Outreach lines: four station pages each, eight numbered stations in order, linked from their department, no \"wave\" in the Outreach line", () => {
  const lines = [
    { id: "social-line", pages: ["order", "variants", "queue", "digest"], first: ["1.", "2."], from: "order-department-marketing-social", last: "8." },
    { id: "outreach-line", pages: ["order", "draw", "funnel", "digest"], first: ["1.", "2."], from: "order-department-sales-outreach", last: "8." },
  ]
  for (const line of lines) {
    assert.deepEqual(childrenOf(line.id, PAGES).map((p) => p.id), line.pages.map((s) => `${line.id}-${s}`))
    const heads = line.pages.flatMap((s) => PAGES.find((p) => p.id === `${line.id}-${s}`)!.blocks[0].phases!.map((p) => p.head.en))
    const numbered = heads.map((h) => h.match(/^(\d+)\./)?.[1]).filter(Boolean).map(Number)
    assert.deepEqual(numbered, [1, 2, 3, 4, 5, 6, 7, 8], `${line.id}: stations are numbered 1 to 8 in order`)
    const from = PAGES.find((p) => p.id === line.from)!
    assert.ok(from.blocks.some((b) => b.cards?.some((c) => c.page === line.id)), `${line.from} links ${line.id}`)
    for (const p of PAGES.filter((q) => q.id === line.id || q.parent === line.id)) assert.ok(!/\bwaves?\b/i.test(JSON.stringify(p)), `${p.id}: the word wave`)
  }
  // The line comes right after the Support line, in the order Support, Social, Outreach.
  const at = (id: string) => PAGES.findIndex((p) => p.id === id)
  assert.ok(at("social-line") > at("support-line-subs") && at("outreach-line") > at("social-line-digest"))
})

test("every station has at least two children", () => {
  for (const st of childrenOf("order", PAGES)) assert.ok(childrenOf(st.id, PAGES).length >= 2, `${st.id}: fewer than two children`)
})

test("flowcharts and tracking rows have both languages", () => {
  const both = (page: string, t: { en: string; ar: string }) => assert.ok(t.en.trim() && t.ar.trim(), `${page}: a text is missing a language: ${t.en || t.ar}`)
  const walk = (page: string, steps: FlowStep[]) => {
    for (const s of steps) {
      both(page, s.text)
      if (s.note) both(page, s.note)
      assert.match(s.text.ar, /[؀-ۿ]/, `${page}: the Arabic is not Arabic: ${s.text.ar}`)
      for (const b of s.branches ?? []) {
        both(page, b.label)
        walk(page, b.steps)
      }
    }
  }
  for (const p of PAGES) for (const b of blocksOf(p)) {
    for (const f of flowsOf(b)) walk(p.id, f)
    for (const r of b.track ?? []) both(p.id, r.text)
  }
})

test("the orderchain comes first, and the path of a page climbs its parents", () => {
  assert.equal(PAGES[0].id, "order")
  assert.equal(PAGES[0].title.en, "Orderchain")
  assert.deepEqual(pathOf("order", PAGES), ["order"])
  const deep = PAGES.find((p) => depthOf(p, PAGES) === 2)!
  assert.deepEqual(pathOf(deep.id, PAGES), [PAGES.find((p) => p.id === deep.parent)!.parent, deep.parent, deep.id])
  assert.deepEqual(pathOf("nope", PAGES), [])
})

test("the six doors, in order, one page each", () => {
  assert.deepEqual(childrenOf("order-doors", PAGES).map((p) => p.title.en), ["Chat", "Issues", "Jobs", "WhatsApp", "Slack", "Terminal"])
  for (const p of childrenOf("order-doors", PAGES)) assert.equal(childrenOf(p.id, PAGES).length, 0, p.id)
})

test("the first column is folders only, mirroring the app's menu, in order", () => {
  const top = PAGES.filter((p) => !p.parent)
  for (const p of top.slice(1)) assert.ok(childrenOf(p.id, PAGES).length > 0, `${p.id}: a top-level page that is not a folder`)
  assert.ok(childrenOf("order", PAGES).length > 0)
  assert.deepEqual(
    top.map((p) => p.title.en),
    ["Orderchain", "Compute", "Support", "Social", "Outreach", "Start", "Issues", "Sessions", "Terminal", "Plugins", "Root", "Registry", "Settings", "Office", "Wallet"],
  )
  assert.deepEqual(childrenOf("settings", PAGES).map((p) => p.title.en), ["General", "Model", "Agents", "Config", "Health", "Engine", "Jobs", "Setup"])
  assert.deepEqual(childrenOf("office", PAGES).map((p) => p.id), ["messages", "calendar", "notes", "contacts", "meetings"])
  assert.deepEqual(childrenOf("wallet", PAGES).map((p) => p.id), ["model", "compassion", "work", "owed", "coin", "contract", "fair", "refs"].map((s) => `wallet-${s}`))
  assert.deepEqual(childrenOf("wallet-work", PAGES).map((p) => p.id), ["wallet-did", "wallet-scored", "wallet-ledger"])
})

test("chains, people and links: both languages, their pages and photo exist, links are https, slots are known", () => {
  const both = (page: string, t: { en: string; ar: string }) => {
    assert.ok(t.en.trim() && t.ar.trim(), `${page}: a text is missing a language`)
    assert.match(t.ar, /[؀-ۿ]/, `${page}: the Arabic is not Arabic: ${t.ar}`)
  }
  for (const p of PAGES) for (const b of blocksOf(p)) {
    if (b.live) assert.ok(["rounds", "graph", "score", "verify", "owed"].includes(b.live), `${p.id}: no widget ${b.live}`)
    if (b.chain) {
      const { stations, feedback } = b.chain
      for (const s of stations) {
        for (const t of [s.name, s.note, ...s.points]) both(p.id, t)
        assert.ok(PAGES.some((q) => q.id === s.page), `${p.id}: no page ${s.page}`)
      }
      for (const t of [feedback.name, feedback.note]) both(p.id, t)
      for (const i of [feedback.from, feedback.to]) assert.ok(stations[i], `${p.id}: no station ${i}`)
    }
    if (b.person) {
      for (const t of [b.person.name, b.person.role, b.person.credit, ...b.person.lines]) both(p.id, t)
      assert.ok(existsSync(join(SRC, "../../public", b.person.photo)), `${p.id}: ${b.person.photo}`)
    }
    for (const l of [...(b.links ?? []), ...(b.person?.links ?? [])]) {
      both(p.id, l.text)
      both(p.id, l.by)
      assert.ok(l.url.startsWith("https://"), `${p.id}: ${l.url}`)
    }
  }
})

test("a card opens a page that exists, with its line in both languages and a mark that is on disk", () => {
  for (const p of PAGES) for (const b of blocksOf(p)) for (const c of b.cards ?? []) {
    assert.ok(PAGES.some((q) => q.id === c.page), `${p.id}: no page ${c.page}`)
    assert.ok(c.text.en.trim() && /[؀-ۿ]/.test(c.text.ar), `${p.id}: ${c.page}`)
    if (c.mark.startsWith("/")) assert.ok(existsSync(join(SRC, "../../public", c.mark)), c.mark)
  }
})

test("the Chat page: nine parts, each card with its detail and model, and every model of the app in it", () => {
  const chat = PAGES.find((p) => p.id === "order-doors-chat")!
  const phases = chat.blocks.find((b) => b.phases)!.phases!
  assert.equal(phases.length, 9)
  const used = new Set<string>()
  let cards = 0
  const walk = (steps: FlowStep[]) => {
    for (const s of steps) {
      cards += 1
      if (s.kind !== "ask") assert.ok(s.note && s.model && s.code, s.text.en)
      if (s.model) used.add(s.model)
      for (const b of s.branches ?? []) walk(b.steps)
    }
  }
  for (const p of phases) walk(p.steps)
  assert.ok(cards >= 45, `${cards} cards`)
  for (const id of Object.keys(MODELS)) assert.ok(used.has(id), `${id} is not in the chart`)
})

test("every model says what it is set to, in both languages, with logos that are on disk, for every setting", () => {
  const lives: Live[] = [
    ...(["haiku", "local", "both", "off"] as const).map((front) => ({ ...DEFAULTS, front })),
    ...(["auto", "opus", "sonnet"] as const).map((policy) => ({ ...DEFAULTS, policy })),
    ...(["auto", "ask", "off"] as const).map((fallback) => ({ ...DEFAULTS, fallback })),
    ...["agent:claude", "agent:codex", "agent:agy", "agent:opencode", "agent:hermes", "seat:chatgpt", "seat:gemini", "seat:unheard-of"].map((target) => ({ ...DEFAULTS, target })),
    { ...DEFAULTS, aloud: true },
    ...(["haiku", "local", "both", "off"] as const).map((front) => ({ ...DEFAULTS, front, local: true })),
  ]
  for (const id of Object.keys(MODELS) as ModelId[]) for (const l of lives) {
    const { text, logos } = MODELS[id].now(l)
    assert.ok(text.en.trim() && text.ar.trim(), id)
    for (const f of logos) assert.ok(existsSync(join(SRC, "../../public", f)), f)
  }
  assert.equal(MODELS.first.now({ ...DEFAULTS, front: "both" }).text.en, "MiniCPM5 2B, then Haiku 5.5")
  // Haiku with the 2B behind it (ready on this computer) says so; with no 2B, or any other mode, the line is as it was.
  assert.equal(MODELS.first.now({ ...DEFAULTS, front: "haiku", local: true }).text.en, "Haiku 5.5, then MiniCPM5 2B")
  assert.equal(MODELS.first.now({ ...DEFAULTS, front: "haiku", local: true }).text.ar, "Haiku 5.5 ثم MiniCPM5 2B")
  assert.equal(MODELS.first.now({ ...DEFAULTS, front: "haiku", local: false }).text.en, "Haiku 5.5")
  assert.equal(MODELS.first.now({ ...DEFAULTS, front: "local", local: true }).text.en, "MiniCPM5 2B")
  assert.equal(MODELS.first.now({ ...DEFAULTS, front: "off", local: true }).text.en, "Off")
  assert.equal(MODELS.first.now({ ...DEFAULTS, front: "both", local: true }).text.en, "MiniCPM5 2B, then Haiku 5.5")
  // What /model fixed for the one who answers wins over the policy, and only for that one.
  const pick = { model: "claude-opus-5-5", effort: null, label: "Opus 5.5" }
  assert.equal(MODELS.claude.now({ ...DEFAULTS, policy: "sonnet", pick }).text.en, "Opus 5.5")
  assert.equal(MODELS.claude.now({ ...DEFAULTS, policy: "sonnet", target: "agent:codex", pick }).text.en, "Sonnet 5.5")
})

// ---- the one pattern (Doors and Chat): a folder opens with cards for its own pages, a page opens with its chart ----

test("a folder opens with a card for each of its pages, in order", () => {
  for (const p of PAGES.filter((q) => !q.view && childrenOf(q.id, PAGES).length > 0)) {
    assert.deepEqual(p.blocks[0]?.cards?.map((c) => c.page), childrenOf(p.id, PAGES).map((c) => c.id), p.id)
  }
})

test("a page opens with its chart (the Chat page with its models), and its lists stay short", () => {
  for (const p of PAGES.filter((q) => !q.view)) {
    // Jobs says where they run first, then draws its chart; the Wallet's model opens with who it is from, then its chain.
    if (p.id === "wallet-model") assert.ok(p.blocks[0]?.person && p.blocks[1]?.chain, `${p.id}: the person first, then the chain`)
    const first = p.blocks[p.id === "order-doors-jobs" || p.id === "wallet-model" ? 1 : 0]
    if (childrenOf(p.id, PAGES).length === 0) {
      const opens = (b?: Block): boolean => !!(b?.flow || b?.phases || b?.chain || b?.links || b?.models || b?.network || (b?.picker?.length && b.picker.every((c) => opens(c.blocks[0]))))
      assert.ok(opens(first), `${p.id}: no chart first`)
    }
    for (const b of blocksOf(p)) assert.ok((b.items?.length ?? 0) <= 7, `${p.id}: ${b.head?.en} has ${b.items?.length} items`)
    for (const b of blocksOf(p)) for (const x of [...(b.items ?? []), ...(b.lines ?? [])]) assert.ok(x.en.length <= 180, `${p.id}: ${b.head?.en}: a line of ${x.en.length} letters: ${x.en.slice(0, 60)}`)
  }
})

test("every path of a chart starts at a start and ends at an end", () => {
  const closes = (steps: FlowStep[]): boolean => {
    const last = steps.at(-1)
    return !!last && (last.kind === "end" || last.kind === "fail" || (!!last.branches?.length && last.branches.every((b) => closes(b.steps))))
  }
  for (const p of PAGES) for (const b of blocksOf(p)) if (b.flow) {
    assert.equal(b.flow[0].kind, "start", `${p.id}: ${b.head?.en}`)
    assert.ok(closes(b.flow), `${p.id}: ${b.head?.en} does not end`)
  }
})

test("eight departments, each a folder with a folder for each of its parts, as kun's packs list them", () => {
  // The parts come from gate/packs.fixture.json, kun's packs as `pnpm kun:sync` last copied them: a sub added,
  // renamed or merged in kun fails here until its docs page follows. Order inside a department is the page's own.
  const packs = JSON.parse(readFileSync(new URL("../gate/packs.fixture.json", import.meta.url), "utf8")) as { department: string; sub_rules: { name: string }[] }[]
  const PARTS = Object.fromEntries(packs.map((p) => [p.department, p.sub_rules.map((s) => s.name).sort()]))
  const root = "order-department"
  const depts = childrenOf(root, PAGES).map((p) => p.id.replace(`${root}-`, ""))
  assert.deepEqual([...depts].sort(), Object.keys(PARTS).sort())
  for (const d of depts) {
    const folders = childrenOf(`${root}-${d}`, PAGES).filter((p) => childrenOf(p.id, PAGES).length > 0)
    assert.deepEqual(folders.map((p) => p.id.replace(`${root}-${d}-`, "")).sort(), PARTS[d], `${d}: the docs folders and kun's subs differ`)
  }
})

test("every page is named in one word, and each running sub-department has Sprint, Queue, Jobs and Prompts", () => {
  // The English name is the keyword; Arabic takes as many words as it needs, and a banner heading is a sentence, not a name.
  for (const p of PAGES) assert.ok(!/\s/.test(p.title.en.trim()), `${p.id}: ${p.title.en}`)
  for (const sub of ["order-department-marketing-social", "order-department-sales-outreach", "order-department-video-production"]) {
    assert.deepEqual(childrenOf(sub, PAGES).map((p) => p.title.en), ["Sprint", "Queue", "Jobs", "Prompts"])
    const requests = PAGES.find((p) => p.id === `${sub}-prompts`)!.blocks[0].picker ?? []
    assert.ok(requests.length > 0, `${sub}: no ready request on Prompts`)
    for (const c of requests) assert.ok(!/\s/.test(c.title.en.trim()), `${c.id}: ${c.title.en}`)
  }
})

test("Outreach's queue is one page: the four brands behind a select, Hogwarts first, each with its lanes", () => {
  const queue = "order-department-sales-outreach-queue"
  assert.equal(childrenOf(queue, PAGES).length, 0, "Queue is one page")
  const brands = PAGES.find((p) => p.id === queue)!.blocks[0].picker!
  const lanes = brands.map((b) => [b.title.en, b.blocks.map((l) => l.head!.en)])
  for (const [, names] of lanes) for (const n of names) assert.ok(!/\s/.test(n as string), `${n}`)
  const every = ["Marketers", "Partners", "Sponsors", "Funding", "Press"]
  assert.deepEqual(lanes, [
    ["Hogwarts", ["Schools", "Groups", "Nurseries", "Institutes", "Universities", "Ministries", "Charities", ...every]],
    ["Mkan", ["Hosts", "Brokers", "Tenants", "Hotels", "Developers", "Employers", ...every]],
    ["Kun", ["Studios", "Developers", "Teams", "Universities", ...every]],
    ["Databayt", ["Businesses", "Tenders", "Contracts", "Talent", ...every]],
  ])
})
