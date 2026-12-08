// node --test src/components/gabriel/intent.test.ts
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { makeCtx } from "../chat/context-vector.ts"
import { EMPTY_VOCAB } from "../gate/pure.ts"
import { saneCategories } from "../gate/task.ts"
import type { GatePack, GateSource } from "../gate/types.ts"
import { buildTask, runGate } from "../intent/recorded.ts"
import { awareness, workIntent } from "./intent-pure.ts"
import type { Actor } from "./intelligence.ts"

const PACKS: GatePack[] = JSON.parse(readFileSync(new URL("../gate/packs.fixture.json", import.meta.url), "utf8"))
const categories = saneCategories(JSON.parse(readFileSync(new URL("../gate/categories.fixture.json", import.meta.url), "utf8")))
const actor: Actor = { id: "someone", role: "tech", kind: "user" }

const task = (raw: string, source: GateSource = "typed", refined: string | null = null) =>
  buildTask(runGate({ raw, source, selectedDept: "tech", packs: PACKS, vocab: EMPTY_VOCAB, catalog: [], repo: "machine" }), { id: "t1", refined, categories, selectedDept: "tech" })

test("an intent carries the gate's own task, unchanged", () => {
  const spec = task("fix the login page")
  const w = workIntent(spec, actor)
  assert.equal(w.spec, spec)
  assert.equal(w.id, "t1")
  assert.equal(w.status, "draft")
  assert.equal(w.origin, "chat")
  assert.equal(w.objective, spec.corrected)
  assert.deepEqual(w.contextRefs.find((r) => r.kind === "repo"), { kind: "repo", value: "machine", authority: "selected" })
})

test("a spoken task came in by voice; a refined one states the refined objective", () => {
  assert.equal(workIntent(task("fix the login page", "voice"), actor).origin, "voice")
  assert.equal(workIntent(task("fix the login page", "voice"), actor, { origin: "issue" }).origin, "issue")
  assert.equal(workIntent(task("fix login", "typed", "Repair the login page"), actor).objective, "Repair the login page")
})

test("the snapshot holds null for what was not picked", () => {
  const a = awareness(makeCtx({ dept: "tech", repo: "machine" }), "someone", new Date(0))
  assert.deepEqual(a, {
    ts: "1970-01-01T00:00:00.000Z",
    profile: { login: "someone", dept: "tech", sub: null },
    workspace: { repo: "machine", block: null },
    issue: null,
    environment: { health: null, lang: "en", target: "kun:kun" },
  })
})
