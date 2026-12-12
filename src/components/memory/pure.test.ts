// node --test src/components/memory/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { canAct, canForget, factBySlug, hintOf, listFacts, memoryHref, orderProposals, proposalById, sourceOf, toneOf, waitingCount } from "./pure.ts"
import type { BrainProposal, MemoryRow } from "./types.ts"

const p = (id: string, status: string, canDecide: boolean, createdAt: string): BrainProposal => ({
  id, author: "hassan", department: null, slug: id, title: id, type: "project", body: "b", status,
  decidedBy: null, decidedAt: null, reason: null, appliedSha: null, createdAt, canDecide,
})

test("only a pending proposal kun lets this person decide has buttons", () => {
  assert.equal(canAct(p("a", "pending", true, "1")), true)
  assert.equal(canAct(p("a", "pending", false, "1")), false)
  assert.equal(canAct(p("a", "accepted", true, "1")), false)
})

test("the list puts the ones waiting on me first, then other pending, then the rest, newest first", () => {
  const list = [
    p("old-done", "applied", false, "2026-12-03"),
    p("mine-pending", "pending", false, "2026-12-01"),
    p("wait-old", "pending", true, "2026-12-01"),
    p("wait-new", "pending", true, "2026-12-02"),
    p("rejected", "rejected", true, "2026-12-02"),
  ]
  assert.deepEqual(orderProposals(list).map((x) => x.id), ["wait-new", "wait-old", "mine-pending", "old-done", "rejected"])
  assert.equal(waitingCount(list), 2)
  assert.equal(list[0].id, "old-done", "the input is not mutated")
})

test("lookup, tone and hint", () => {
  const list = [p("a", "pending", true, "1")]
  assert.equal(proposalById(list, "a")?.id, "a")
  assert.equal(proposalById(list, "zzz"), null)
  assert.equal(proposalById(list, null), null)
  assert.deepEqual(["pending", "accepted", "applied", "rejected", "later"].map(toneOf), ["wait", "ok", "ok", "no", "none"])
  assert.equal(hintOf("\n**24 SAR a student.** More.\nSecond"), "24 SAR a student. More.")
  assert.equal(hintOf(""), "")
})

const row = (id: number, scope: string, slug: string, source: string | null): MemoryRow => ({
  id, scope, dept: null, kind: "project", title: slug, slug, body: "b", why: null, how: null, source, importance: 3, pinned: false, uses: 0,
  lastUsed: null, validFrom: 1, validTo: null, supersededBy: null, hash: String(id),
})

test("a fact says where it came from, and only this Mac's and the team's can be forgotten", () => {
  const mine = row(1, "me", "a", "/Users/x/.kun/memory/me/a.md")
  const org = row(2, "org", "b", "/Users/x/kun/.claude/memory/facts/b.md")
  const claude = row(3, "me", "c", "/Users/x/.claude/projects/-Users-x-kun/memory/c.md")
  const win = row(4, "me", "d", "C:\\Users\\x\\.claude\\projects\\p\\memory\\d.md")
  const team = row(5, "team", "e", "/Users/x/.kun/machine/notes/memory/e.md")
  const codex = row(6, "me", "f", "/Users/x/.codex/AGENTS.md#1")
  const gemini = row(7, "me", "g", "/Users/x/.gemini/GEMINI.md")
  const drop = row(8, "me", "h", "/Users/x/.kun/memory/import/chat-export.md#2")
  assert.deepEqual([mine, org, claude, win, team, codex, gemini, drop].map(sourceOf), ["mac", "kun", "claude", "claude", "team", "codex", "gemini", "import"])
  assert.deepEqual([mine, org, claude, team, codex, gemini, drop].map(canForget), [true, false, false, true, false, false, false])
})

test("the one list searches title and body, most important first, newest first inside", () => {
  const r = (id: number, title: string, body: string, importance: number, validFrom: number): MemoryRow => ({ ...row(id, "me", title, null), title, body, importance, validFrom })
  const rows = [r(1, "Pilot price", "24 SAR", 3, 10), r(2, "Ports", "always 3000", 5, 5), r(3, "Hogwarts", "price list", 3, 20), r(4, "Old", "x", 1, 99)]
  assert.deepEqual(listFacts(rows, "").map((x) => x.id), [2, 3, 1, 4])
  assert.deepEqual(listFacts(rows, "  PRICE ").map((x) => x.id), [3, 1])
  assert.deepEqual(listFacts(rows, "zzz"), [])
  assert.equal(rows[0].id, 1, "the input is not mutated")
})

test("the open fact comes from the address, and the memory lives in Settings", () => {
  assert.equal(memoryHref("ar", "a b"), "/ar/settings/?view=memory&item=a%20b")
  assert.equal(memoryHref("en"), "/en/settings/?view=memory")
  const list = [row(1, "me", "a", null)]
  assert.equal(factBySlug(list, "a")?.id, 1)
  assert.equal(factBySlug(list, "zzz"), null)
  assert.equal(factBySlug(list, null), null)
})
