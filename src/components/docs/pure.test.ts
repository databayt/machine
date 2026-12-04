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
  assert.deepEqual([...ids], ["start", "issue", "chat", "plugins", "root", "machines", "health", "wallet", "messages", "calendar", "notes", "contacts", "meetings", "machine", "order"])
})
