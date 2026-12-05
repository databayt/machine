import assert from "node:assert/strict"
import { test } from "node:test"

import { PAGES } from "./config.ts"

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
  assert.deepEqual([...ids], ["start", "issue", "chat", "plugins", "root", "machines", "health", "wallet", "messages", "calendar", "notes", "contacts", "meetings", "machine", "order", "order-doors", "order-gate", "order-prompt", "order-gabriel", "order-department", "order-steps", "order-ledger"])
})

test("the seven stations of the order chain are complete pages under the chain", () => {
  const stations = PAGES.filter((p) => p.parent === "order")
  assert.equal(stations.length, 7)
  assert.equal(new Set(stations.map((p) => p.id)).size, 7)
  for (const p of stations) {
    assert.ok(PAGES.some((q) => q.id === p.parent), `${p.id}: parent page is missing`)
    assert.ok(p.blocks.length > 0, `${p.id}: no blocks`)
    const texts = [p.title, p.lead, ...(p.eyebrow ? [p.eyebrow] : []), ...p.blocks.flatMap((b) => [...(b.head ? [b.head] : []), ...(b.lines ?? []), ...(b.items ?? [])])]
    for (const t of texts) {
      assert.ok(t.en.trim(), `${p.id}: an English text is empty`)
      assert.ok(t.ar.trim(), `${p.id}: an Arabic text is empty`)
    }
  }
})
