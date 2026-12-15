// node --test src/components/support/board-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import type { BoardRow } from "../reports/types.ts"
import { addressOf, canReject, canTake, canUndo, counts, fixMissing, hasDetail, inStage, pickStage, refName, rowByKey, stageOf, stageOfView, whyOf } from "./board-pure.ts"
import { boardCopy } from "./config-board.ts"

const row = (over: Partial<BoardRow> = {}): BoardRow => ({
  key: "rpaaaaaaaaaa", repo: "nmbd", number: 31, ref: "rpaaaaaaaaaa", title: "t", url: null, stage: "new", priority: "P2", reporters: 1, kind: "bug", proof: "none",
  role: null, school: null, page: null, createdAt: null, whyEn: "", whyAr: "", decidedBy: null, evidence: 0, commit: null, suggestion: null, decided: false, locked: false, worker: null, ...over,
})

test("the older views land on a stage", () => {
  assert.equal(stageOfView("reports"), "new")
  assert.equal(stageOfView("accepted"), "investigating")
  assert.equal(stageOfView("fixing"), "fixing")
  assert.equal(stageOfView("whatsapp"), "new")
  assert.equal(stageOfView(null), "new")
  assert.equal(stageOf("held"), "held")
  assert.equal(stageOf("nope"), null)
})

test("counts, stages and the stage to open", () => {
  const rows = [row(), row({ key: "b", stage: "held" }), row({ key: "c", stage: "held" }), row({ key: "d", stage: "odd" })]
  const n = counts(rows)
  assert.deepEqual([n.new, n.held, n.shipped], [1, 2, 0])
  assert.deepEqual(inStage(rows, "held").map((r) => r.key), ["b", "c"])
  assert.equal(pickStage(rows, null), "held", "what needs a person first")
  assert.equal(pickStage([row()], null), "new")
  assert.equal(pickStage(rows, "fixing"), "fixing", "an asked stage wins")
  assert.equal(pickStage(rows, "bogus"), "held")
  assert.equal(rowByKey(rows, "c")?.key, "c")
  assert.equal(rowByKey(rows, null), null)
})

test("which buttons a row has", () => {
  assert.deepEqual([canTake(row()), canReject(row()), canUndo(row())], [true, true, false])
  assert.deepEqual([canTake(row({ stage: "investigating" })), canReject(row({ stage: "investigating" }))], [false, true])
  assert.equal(canTake(row({ stage: "fixing" })), false)
  assert.equal(canUndo(row({ stage: "investigating", decided: true })), true)
  assert.equal(canUndo(row({ stage: "tonight", decided: true, locked: true })), false, "the night's batch has it")
  assert.equal(canUndo(row({ decided: true, ref: null })), false, "no service ref")
  assert.equal(canTake(row({ number: null })), false, "no issue to act on")
  assert.equal(hasDetail(row({ ref: null })), false)
})

test("names, the why line and the address", () => {
  assert.equal(refName(row()), "nmbd#31")
  assert.equal(refName(row({ number: null })), "rpaaaaaaaaaa")
  assert.equal(whyOf({ whyEn: "en", whyAr: "ar" }, true), "ar")
  assert.equal(whyOf({ whyEn: "en", whyAr: "" }, true), "en")
  assert.equal(addressOf("view=reports", { stage: "held" }), "view=reports&stage=held")
  assert.equal(addressOf("view=reports&stage=held&item=x", { item: null }), "view=reports&stage=held")
  assert.equal(addressOf("view=reports", { item: "rpaaaaaaaaaa" }), "view=reports&item=rpaaaaaaaaaa")
})

test("every string of the board copy has both languages", () => {
  const walk = (o: unknown, path: string): void => {
    const c = o as { en?: unknown; ar?: unknown }
    if (typeof c.en === "string" || typeof c.ar === "string") {
      assert.ok(typeof c.en === "string" && c.en && typeof c.ar === "string" && c.ar, path)
      return
    }
    for (const [k, v] of Object.entries(o as object)) walk(v, `${path}.${k}`)
  }
  walk(boardCopy, "boardCopy")
})

test("what this computer lacks to make fixes", () => {
  assert.equal(fixMissing({ fix: null }), null)
  for (const code of ["macos", "sandbox", "script", "modules"] as const) {
    assert.equal(fixMissing({ fix: code }), code)
    assert.ok(boardCopy.missing[code].en.length > 0 && boardCopy.missing[code].ar.length > 0)
  }
  assert.equal(fixMissing({ fix: "something else" }), null, "a word the screen does not know says nothing")
  assert.ok(boardCopy.cannotFix.en.includes("{what}") && boardCopy.cannotFix.ar.includes("{what}"))
})
