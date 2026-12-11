// node --test src/components/memory/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { canAct, canForget, factBySlug, groupOf, hintOf, inScope, memoryHref, orderProposals, proposalById, scopeOf, toneOf, waitingCount } from "./pure.ts"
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

test("a fact belongs to the tab its file says: the company's, Claude Code's, or this computer's", () => {
  const mine = row(1, "me", "a", "/Users/x/.kun/memory/me/a.md")
  const org = row(2, "org", "b", "/Users/x/kun/.claude/memory/facts/b.md")
  const claude = row(3, "me", "c", "/Users/x/.claude/projects/-Users-x-kun/memory/c.md")
  const win = row(4, "me", "d", "C:\\Users\\x\\.claude\\projects\\p\\memory\\d.md")
  const team = row(5, "team", "e", "/Users/x/.kun/machine/notes/memory/e.md")
  assert.deepEqual([mine, org, claude, win, team].map(groupOf), ["me", "org", "claude", "claude", "team"])
  assert.deepEqual(inScope([mine, org, claude], "claude").map((r) => r.slug), ["c"])
  assert.deepEqual([canForget(mine), canForget(org), canForget(claude), canForget(team)], [true, false, false, true])
})

test("the tab and the open fact come from the address", () => {
  assert.equal(scopeOf("org"), "org")
  assert.equal(scopeOf("team"), "team")
  assert.equal(scopeOf("everyone"), "me")
  assert.equal(scopeOf(null), "me")
  assert.equal(memoryHref("ar", "claude", "a b"), "/ar/memory/?scope=claude&item=a%20b")
  assert.equal(memoryHref("en"), "/en/memory/?scope=me")
  const list = [row(1, "me", "a", null)]
  assert.equal(factBySlug(list, "a")?.id, 1)
  assert.equal(factBySlug(list, "zzz"), null)
  assert.equal(factBySlug(list, null), null)
})
