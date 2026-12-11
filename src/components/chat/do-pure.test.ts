import assert from "node:assert/strict"
import { test } from "node:test"
import { doHref, doKey, doLabel, newcomer, newcomerRows, stripDoMarkers } from "./do-pure.ts"

test("a streaming reply loses a finished or half-written marker and what follows", () => {
  assert.equal(stripDoMarkers("Hello.\n[[do:fix:node]]"), "Hello.")
  assert.equal(stripDoMarkers("Hello.\n[[do:fi"), "Hello.")
  assert.equal(stripDoMarkers("No marker"), "No marker")
})

test("hrefs and keys", () => {
  assert.equal(doHref("ar", "settings"), "/ar/settings/")
  assert.equal(doKey({ kind: "fix", id: "node" }), "fix:node")
  assert.equal(doKey({ kind: "open", route: "setup" }), "open:setup")
  assert.equal(doKey({ kind: "update-app" }), "update-app")
})

test("labels are bilingual", () => {
  assert.equal(doLabel({ kind: "run" }, false), "Finish setup")
  assert.equal(doLabel({ kind: "run" }, true), "أكمل الإعداد")
  assert.equal(doLabel({ kind: "open", route: "settings" }, false), "Open Settings")
  assert.equal(doLabel({ kind: "fix", id: "node" }, true), "أصلح node")
})

const red = { level: "red" as const, missing: 2 }
const green = { level: "green" as const, missing: 0 }

test("newcomer: a red or orange card, or no department", () => {
  assert.equal(newcomer({ cards: [green], department: "support" }), false)
  assert.equal(newcomer({ cards: [green, { level: "unknown", missing: 1 }], department: "support" }), false)
  assert.equal(newcomer({ cards: [red], department: "support" }), true)
  assert.equal(newcomer({ cards: [{ level: "orange", missing: 1 }], department: "support" }), true)
  assert.equal(newcomer({ cards: [green], department: " " }), true)
})

test("newcomer rows: finish setup with the steps left, the department, the update", () => {
  const rows = newcomerRows({ cards: [red, { level: "orange", missing: 1 }, green], department: "", updateAvailable: true }, false)
  assert.deepEqual(rows.map((r) => r.id), ["do:run", "do:open:settings", "do:update-app"])
  assert.equal(rows[0]!.title, "Finish setup (3 steps left)")
  assert.equal(rows[2]!.why, "a new version is ready")
  const ar = newcomerRows({ cards: [red], department: "support", updateAvailable: false }, true)
  assert.deepEqual(ar.map((r) => r.id), ["do:run", "do:update-app"])
  assert.equal(ar[0]!.title, "أكمل الإعداد (تبقى 2 خطوات)")
})

test("a ready person gets no newcomer rows", () => {
  assert.deepEqual(newcomerRows({ cards: [green], department: "sales", updateAvailable: true }, false), [])
})
