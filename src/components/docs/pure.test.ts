import assert from "node:assert/strict"
import { test } from "node:test"

import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { childrenOf, depthOf, pathOf, PAGES } from "./config.ts"
import type { FlowStep } from "./config.ts"

test("every guide page has an id, both languages, and something to read", () => {
  const ids = new Set<string>()
  for (const p of PAGES) {
    assert.ok(!ids.has(p.id), `duplicate id ${p.id}`)
    ids.add(p.id)
    for (const t of [p.title, p.lead, ...p.blocks.flatMap((b) => [...(b.head ? [b.head] : []), ...(b.lines ?? []), ...(b.items ?? [])])]) {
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

test("every parent names an existing page, depth stays within 2, and a page follows its parent", () => {
  PAGES.forEach((p, i) => {
    if (p.parent) {
      const at = PAGES.findIndex((q) => q.id === p.parent)
      assert.ok(at >= 0, `${p.id}: parent ${p.parent} does not exist`)
      assert.ok(at < i, `${p.id}: comes before its parent ${p.parent}`)
    }
    assert.ok(depthOf(p, PAGES) <= 2, `${p.id}: deeper than 2`)
  })
  assert.equal(depthOf(PAGES.find((p) => p.id === "order")!, PAGES), 0)
  assert.equal(depthOf(PAGES.find((p) => p.id === "order-gate")!, PAGES), 1)
  assert.deepEqual(childrenOf("order", PAGES).map((p) => p.id), ["order-doors", "order-gate", "order-prompt", "order-gabriel", "order-department", "order-steps", "order-ledger"])
})

const SRC = join(import.meta.dirname, "..")
/** Every code reference in the guide: flow steps (through their branches) and track rows. */
function codes(): { page: string; code: string }[] {
  const out: { page: string; code: string }[] = []
  const walk = (page: string, steps: FlowStep[]) => {
    for (const s of steps) {
      if (s.code) out.push({ page, code: s.code })
      for (const b of s.branches ?? []) walk(page, b.steps)
    }
  }
  for (const p of PAGES) for (const b of p.blocks) {
    if (b.flow) walk(p.id, b.flow)
    for (const r of b.track ?? []) out.push({ page: p.id, code: r.code })
  }
  return out
}

test("every code reference is an issue like kun#269, or '<path> <name>' with the name in that file", () => {
  for (const { page, code } of codes()) {
    if (/^[\w.-]+#\d+$/.test(code)) continue
    const m = code.match(/^(\S+) ([A-Za-z_$][\w$]*)$/)
    assert.ok(m, `${page}: bad code reference "${code}"`)
    const file = join(SRC, m[1])
    assert.ok(existsSync(file), `${page}: ${m[1]} is not a file under src/components`)
    assert.ok(new RegExp(`\\b${m[2].replace(/\$/g, "\\$")}\\b`).test(readFileSync(file, "utf8")), `${page}: ${m[2]} is not in ${m[1]}`)
  }
})

test("every station has at least two children", () => {
  for (const st of childrenOf("order", PAGES)) assert.ok(childrenOf(st.id, PAGES).length >= 2, `${st.id}: fewer than two children`)
})

test("flowcharts and tracking rows have both languages", () => {
  const both = (page: string, t: { en: string; ar: string }) => assert.ok(t.en.trim() && t.ar.trim(), `${page}: a text is missing a language: ${t.en || t.ar}`)
  const walk = (page: string, steps: FlowStep[]) => {
    for (const s of steps) {
      both(page, s.text)
      assert.match(s.text.ar, /[؀-ۿ]/, `${page}: the Arabic is not Arabic: ${s.text.ar}`)
      for (const b of s.branches ?? []) {
        both(page, b.label)
        walk(page, b.steps)
      }
    }
  }
  for (const p of PAGES) for (const b of p.blocks) {
    if (b.flow) walk(p.id, b.flow)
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
    ["Orderchain", "Start", "Issues", "Sessions", "Terminal", "Plugins", "Root", "Registry", "Settings", "Office", "Wallet"],
  )
  assert.deepEqual(childrenOf("settings", PAGES).map((p) => p.title.en), ["General", "Model", "Agents", "Config", "Health", "Engine", "Jobs", "Setup"])
  assert.deepEqual(childrenOf("office", PAGES).map((p) => p.id), ["messages", "calendar", "notes", "contacts", "meetings"])
  assert.equal(childrenOf("wallet", PAGES).length, 5)
})

test("a card opens a page that exists, with its line in both languages and a mark that is on disk", () => {
  for (const p of PAGES) for (const b of p.blocks) for (const c of b.cards ?? []) {
    assert.ok(PAGES.some((q) => q.id === c.page), `${p.id}: no page ${c.page}`)
    assert.ok(c.text.en.trim() && /[؀-ۿ]/.test(c.text.ar), `${p.id}: ${c.page}`)
    if (c.mark.startsWith("/")) assert.ok(existsSync(join(SRC, "../../public", c.mark)), c.mark)
  }
})
