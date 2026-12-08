// node --test src/components/chat/model-picker.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { buildLanes, type DriverModelsLike } from "./command-pure.ts"
import { cycleEffort, currentIsExtra, effortLine, effortsOf, highlightIndex, moveIndex, pickerKey, pickerRows, selectionOf, startKey, type PickerEnv } from "./model-picker-pure.ts"
import { KUN, targetRows } from "./target-pure.ts"

const rows = targetRows(new Set(["claude", "codex", "opencode", "hermes"]), [{ id: "chatgpt", name: "ChatGPT" }], "Kun")
const read: Record<string, DriverModelsLike> = {
  claude: { kind: "claude", models: [{ id: "opus", name: "Opus 5.5" }, { id: "sonnet", name: "Sonnet 5.5" }, { id: "haiku", name: "Haiku 5.5" }, { id: "fable", name: "Fable" }, { id: "claude-x-9", name: "Claude X" }], free_text: false, efforts: ["low", "medium", "high"] },
  codex: { kind: "codex", models: [{ id: "gpt-5-codex", name: "GPT-5 Codex" }], free_text: false, efforts: ["low", "high"] },
  opencode: { kind: "opencode", models: [{ id: "deepseek/deepseek-v3", name: "DeepSeek V3" }, { id: "fable-2", name: "Fable 2" }], free_text: false, efforts: [] },
  hermes: { kind: "hermes", models: [], free_text: true, efforts: [] },
}
const lanes = buildLanes(rows, read)
const env = (extra: Partial<PickerEnv> = {}): PickerEnv => ({ isAr: false, lanes, current: KUN, pick: null, expanded: false, privateChat: false, ...extra })

test("the rows: Default, Kun's Claude models, one row per other ready lane, then More models", () => {
  const r = pickerRows(env())
  assert.deepEqual(
    r.map((x) => x.label),
    ["Default (recommended)", "Opus 5.5", "Sonnet 5.5", "Haiku 5.5", "Claude X", "Codex", "opencode", "Hermes", "ChatGPT", "More models"],
  )
  // Numbered 1.. except "More models"; Claude Code has no row of its own.
  assert.deepEqual(r.map((x) => x.number), [1, 2, 3, 4, 5, 6, 7, 8, 9, null])
  assert.ok(!r.some((x) => /fable/i.test(`${x.label} ${x.model}`)))
})

test("a Claude model has its family's words; an unknown one has none; Arabic is written too", () => {
  const r = pickerRows(env())
  assert.match(r.find((x) => x.model === "opus")!.desc, /complex/)
  assert.match(r.find((x) => x.model === "haiku")!.desc, /Fastest/)
  assert.equal(r.find((x) => x.model === "claude-x-9")!.desc, "")
  const ar = pickerRows(env({ isAr: true }))
  assert.match(ar.find((x) => x.model === "sonnet")!.desc, /[؀-ۿ]/)
})

test("More models opens in place: the other lanes' models follow it, never Fable", () => {
  const r = pickerRows(env({ expanded: true }))
  const at = r.findIndex((x) => x.kind === "more")
  assert.equal(r[at]!.label, "Fewer models")
  assert.deepEqual(r.slice(at + 1).map((x) => x.label), ["GPT-5 Codex", "DeepSeek V3"])
  assert.deepEqual(r.slice(at + 1).map((x) => x.number), [10, 11])
  assert.equal(r[at + 2]!.logo, "/logos/deepseek.svg") // opencode's model, by its maker
})

test("the current pick has the check, and the highlight starts on it", () => {
  assert.equal(startKey(pickerRows(env())), "default")
  const r = pickerRows(env({ pick: { model: "sonnet", effort: null, label: "Sonnet 5.5" } }))
  assert.equal(r.find((x) => x.current)!.model, "sonnet")
  assert.equal(startKey(r), "model:sonnet")
  assert.equal(pickerRows(env({ current: "agent:codex" })).find((x) => x.current)!.key, "lane:agent:codex")
  // A Claude model keeps Claude Code when that is where the chat runs.
  const cc = pickerRows(env({ current: "agent:claude" }))
  assert.ok(cc.find((x) => x.model === "opus")!.target === "agent:claude")
  assert.ok(cc.find((x) => x.key === "default")!.current)
})

test("a pick inside More models opens it expanded", () => {
  const e = { current: "agent:codex", pick: { model: "gpt-5-codex", effort: null, label: "GPT-5 Codex" } }
  assert.equal(currentIsExtra({ lanes, privateChat: false, ...e }), true)
  assert.equal(currentIsExtra({ lanes, privateChat: false, current: KUN, pick: null }), false)
  const r = pickerRows(env({ ...e, expanded: true }))
  assert.equal(r.find((x) => x.current)!.key, "model:agent:codex:gpt-5-codex")
})

test("only ready lanes are listed; a private chat sees Kun's models alone", () => {
  const some = buildLanes(targetRows(new Set(["claude"]), [], "Kun"), read)
  assert.deepEqual(pickerRows(env({ lanes: some })).map((x) => x.kind), ["default", "model", "model", "model", "model"])
  const priv = pickerRows(env({ privateChat: true }))
  assert.ok(priv.every((x) => x.kind === "default" || x.kind === "model"))
  assert.ok(!priv.some((x) => x.target.startsWith("agent:codex") || x.target.startsWith("seat:") || x.kind === "more"))
})

test("rows that arrive later do not move the highlight", () => {
  const early = buildLanes(targetRows(new Set(["claude", "codex"]), [], "Kun"), { claude: read.claude! })
  const first = pickerRows(env({ lanes: early, expanded: true }))
  const key = "model:sonnet"
  const later = pickerRows(env({ expanded: true }))
  assert.ok(later.length > first.length)
  assert.equal(later[highlightIndex(later, key)]!.key, key)
  // A key that went away falls to the first row, never out of range.
  assert.equal(highlightIndex(first, "gone"), 0)
})

test("↑/↓ wrap; digits pick a numbered row", () => {
  assert.equal(moveIndex(0, 5, -1), 4)
  assert.equal(moveIndex(4, 5, 1), 0)
  assert.equal(moveIndex(2, 5, 1), 3)
  assert.equal(moveIndex(0, 0, 1), 0)
  assert.deepEqual(pickerKey({ key: "3" }, false), { type: "digit", n: 3 })
  assert.equal(pickerKey({ key: "0" }, false), null)
  assert.equal(pickerKey({ key: "3", metaKey: true }, false), null)
})

test("keys: arrows, Enter, s, Esc; effort arrows flip in a right-to-left box; a held key repeats only the arrows", () => {
  assert.deepEqual(pickerKey({ key: "ArrowDown" }, false), { type: "move", delta: 1 })
  assert.deepEqual(pickerKey({ key: "ArrowUp", repeat: true }, false), { type: "move", delta: -1 })
  assert.deepEqual(pickerKey({ key: "ArrowRight" }, false), { type: "effort", delta: 1 })
  assert.deepEqual(pickerKey({ key: "ArrowRight" }, true), { type: "effort", delta: -1 })
  assert.deepEqual(pickerKey({ key: "Enter" }, false), { type: "enter" })
  assert.equal(pickerKey({ key: "Enter", repeat: true }, false), null)
  assert.deepEqual(pickerKey({ key: "s" }, false), { type: "chat" })
  assert.deepEqual(pickerKey({ key: "Escape" }, false), { type: "cancel" })
  assert.equal(pickerKey({ key: "x" }, false), null)
})

test("effort cycles through automatic and the lane's levels, stopping at the ends", () => {
  const e = ["low", "medium", "high"]
  assert.equal(cycleEffort(e, null, 1), "low")
  assert.equal(cycleEffort(e, "low", 1), "medium")
  assert.equal(cycleEffort(e, "high", 1), "high")
  assert.equal(cycleEffort(e, "low", -1), null)
  assert.equal(cycleEffort(e, null, -1), null)
  assert.equal(cycleEffort(e, "gone", 1), "low")
  assert.equal(cycleEffort([], "x", 1), "x")
})

test("the effort line follows the highlighted row's lane", () => {
  const r = pickerRows(env())
  assert.deepEqual(effortsOf(r[1]!, lanes), ["low", "medium", "high"])
  assert.deepEqual(effortsOf(r.find((x) => x.key === "lane:agent:codex")!, lanes), ["low", "high"])
  assert.deepEqual(effortsOf(r.find((x) => x.key === "lane:agent:opencode")!, lanes), [])
  assert.deepEqual(effortsOf(r.at(-1)!, lanes), []) // More models
  assert.equal(effortLine(["low"], "low", false).text.replace(/[\u2066-\u2069]/g, ""), "Low effort")
  assert.equal(effortLine(["low"], null, false).text, "Automatic effort")
  assert.equal(effortLine([], null, false).text, "No effort setting")
  assert.equal(effortLine([], null, false).adjust, "")
  assert.ok(effortLine(["low"], "low", false).adjust.includes("←/→"))
})

test("a selection is the match /model makes, plus the effort only when it changed", () => {
  const r = pickerRows(env())
  const saved = () => null
  const d = selectionOf(r[0]!, { lanes }, {}, saved)!
  assert.equal(d.match.kind, "auto")
  assert.equal(d.target, KUN)
  const o = selectionOf(r[1]!, { lanes }, {}, saved)!
  assert.equal(o.match.kind === "pick" && o.match.choice.model, "opus")
  assert.equal("effort" in o, false)
  assert.equal(selectionOf(r[1]!, { lanes }, { [KUN]: "high" }, saved)!.effort, "high")
  assert.equal(selectionOf(r[1]!, { lanes }, { [KUN]: null }, () => "high")!.effort, null)
  assert.equal("effort" in selectionOf(r[1]!, { lanes }, { [KUN]: "high" }, () => "high")!, false)
  // A lane with no effort setting never carries one.
  const oc = r.find((x) => x.key === "lane:agent:opencode")!
  assert.equal("effort" in selectionOf(oc, { lanes }, { "agent:opencode": "high" }, saved)!, false)
  assert.equal(selectionOf(r.at(-1)!, { lanes }, {}, saved), null)
})

test("Default from another agent returns to Kun", () => {
  const r = pickerRows(env({ current: "agent:codex" }))
  assert.equal(selectionOf(r[0]!, { lanes }, {}, () => null)!.target, KUN)
})
