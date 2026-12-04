// node scripts/gate-eval.ts — how the task categories do: accuracy on the labelled cases (gate/categories.cases.json), the spread over
// this Mac's real prompts (~/.kun/machine/prompts.jsonl, first messages only), and what the gate's pure steps cost per send.
// Reads kun's live categories when the checkout is there, else the fixture. Prints; changes nothing.
import { existsSync, readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { EMPTY_VOCAB, runGate } from "../src/components/gate/pure.ts"
import { buildTask, classify, saneCategories } from "../src/components/gate/task.ts"

const here = new URL("../src/components/gate/", import.meta.url)
const live = join(process.env.KUN_DIR ?? join(homedir(), "kun"), "departments/_shared/categories.json")
const catsFile = existsSync(live) ? live : new URL("categories.fixture.json", here)
const cats = saneCategories(JSON.parse(readFileSync(catsFile, "utf8")))
const packs = JSON.parse(readFileSync(new URL("packs.fixture.json", here), "utf8"))
const cases: { text: string; category: string }[] = JSON.parse(readFileSync(new URL("categories.cases.json", here), "utf8"))

let right = 0
const misses: string[] = []
for (const c of cases) {
  const got = classify(c.text, cats)?.id ?? "none"
  if (got === c.category) right++
  else misses.push(`  ${c.category.padEnd(14)} got ${got.padEnd(14)} ${c.text}`)
}
console.log(`categories: ${String(catsFile)}`)
console.log(`labelled: ${right}/${cases.length} (${Math.round((100 * right) / cases.length)}%)`)
if (misses.length) console.log(misses.join("\n"))

const ledger = join(homedir(), ".kun/machine/prompts.jsonl")
if (existsSync(ledger)) {
  const lines = readFileSync(ledger, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((l) => l.k === "line")
  const spread: Record<string, number> = {}
  let missing = 0
  let mismatch = 0
  const t0 = performance.now()
  for (const l of lines) {
    const g = runGate({ raw: l.raw, source: l.source === "voice" ? "voice" : "typed", selectedDept: l.dept ?? "tech", packs, vocab: EMPTY_VOCAB, catalog: [], repo: l.repo ?? null })
    const t = buildTask(g, { id: "eval", refined: null, categories: cats, selectedDept: l.dept ?? "tech" })
    const k = t.category?.id ?? "none"
    spread[k] = (spread[k] ?? 0) + 1
    if (t.missing.length) missing++
    if (t.repo.mismatch) mismatch++
  }
  const ms = lines.length ? (performance.now() - t0) / lines.length : 0
  console.log(`ledger: ${lines.length} prompts · with Missing ${missing} · repo mismatch ${mismatch} · ${ms.toFixed(2)} ms per send (runGate + buildTask)`)
  console.log(`spread: ${JSON.stringify(spread)}`)
}
