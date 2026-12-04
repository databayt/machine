// node scripts/gate-eval.ts — how the task categories do: accuracy on the labelled cases (gate/categories.cases.json), the spread over
// this Mac's real prompts (~/.kun/machine/prompts.jsonl, first messages only), and what the gate's pure steps cost per send.
// Reads kun's live categories when the checkout is there, else the fixture. Prints; changes nothing, except `--candidates`.
//
//   node scripts/gate-eval.ts                 accuracy, spread, cost per send
//   node scripts/gate-eval.ts --timing        count, p50 and p95 of each stage of prepare() (lines without `stages` are skipped)
//   node scripts/gate-eval.ts --candidates [n]  writes ~/.kun/machine/category-candidates.jsonl, `{ text, guess, category: "" }`
//
// Candidates are for a PERSON to label: only rows he has labelled by hand, and checked redacted, are copied into
// categories.cases.json. Ledger text is never committed, and the file is refused anywhere inside this repo.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { isAbsolute, join, relative, resolve } from "node:path"
import { splitReferences } from "../src/components/chat/attach.ts"
import { EMPTY_VOCAB, runGate } from "../src/components/gate/pure.ts"
import { buildTask, classify, saneCategories } from "../src/components/gate/task.ts"

const here = new URL("../src/components/gate/", import.meta.url)
const live = join(process.env.KUN_DIR ?? join(homedir(), "kun"), "departments/_shared/categories.json")
const catsFile = existsSync(live) ? live : new URL("categories.fixture.json", here)
const cats = saneCategories(JSON.parse(readFileSync(catsFile, "utf8")))
const packs = JSON.parse(readFileSync(new URL("packs.fixture.json", here), "utf8"))
const cases: { text: string; category: string }[] = JSON.parse(readFileSync(new URL("categories.cases.json", here), "utf8"))

/** Mirrors src/components/gate/redact.rs (PEM blocks, URL credentials, name=value secrets, token shapes), plus emails, phones and absolute paths. */
function redact(text: string): string {
  const M = "[redacted]"
  return text
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, M)
    .replace(/\b((?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?):\/\/[^\s:/?#@]*:)[^\s/?#@]+@/gi, `$1${M}@`)
    .replace(/(\b[\w-]*(?:key|token|secret|password|passwd|auth)[\w-]*[ \t]*=[ \t]*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi, `$1${M}`)
    .replace(/("[\w-]*(?:key|token|secret|password|passwd|auth)[\w-]*"[ \t]*:[ \t]*)"[^"]*"/gi, `$1"${M}"`)
    .replace(/\b(?:sk-(?:ant-)?[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9_-]{30,}|github_pat_[A-Za-z0-9_-]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|AIza[A-Za-z0-9_-]{30,}|[sr]k_live_[A-Za-z0-9_-]{16,}|eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+)/g, M)
    .replace(/\b[A-Za-z0-9_-]{24,}\b/g, (w) => (/\d/.test(w) && /[A-Za-z]/.test(w) ? M : w))
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]")
    .replace(/(?<![\w/])\+?\d[\d\s().-]{7,}\d/g, "[phone]")
    .replace(/(?<![\w:/])(?:\/(?:Users|home|var|private|tmp|opt|etc|Volumes)\/[^\s"'`)]+|[A-Za-z]:\\[^\s"'`)]+)/g, "[path]")
}

const args = process.argv.slice(2)
const flag = (name: string) => args.indexOf(name)
const ledgerPath = join(homedir(), ".kun/machine/prompts.jsonl")
const readLedger = (): Record<string, any>[] =>
  existsSync(ledgerPath) ? readFileSync(ledgerPath, "utf8").split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)] } catch { return [] } }).filter((l) => l.k === "line") : []

if (flag("--timing") >= 0) {
  const lines = readLedger().filter((l) => l.stages && typeof l.stages === "object")
  if (!lines.length) {
    console.log(`timing: no ledger line carries stages yet (${existsSync(ledgerPath) ? ledgerPath : "no ledger at " + ledgerPath}); send a prompt from a build with per-stage timing first`)
  } else {
    const pct = (xs: number[], p: number) => xs.slice().sort((a, b) => a - b)[Math.min(xs.length - 1, Math.ceil((p / 100) * xs.length) - 1)]!
    console.log(`timing: ${lines.length} lines with stages (whole ms)`)
    for (const k of ["load", "gate", "refine", "enhance"]) {
      const xs = lines.map((l) => l.stages[k]).filter((v): v is number => typeof v === "number")
      console.log(xs.length ? `  ${k.padEnd(8)} n=${String(xs.length).padEnd(5)} p50=${pct(xs, 50)}  p95=${pct(xs, 95)}` : `  ${k.padEnd(8)} n=0`)
    }
  }
  process.exit(0)
}

if (flag("--candidates") >= 0) {
  const nArg = Number(args[flag("--candidates") + 1])
  const limit = Number.isInteger(nArg) && nArg > 0 ? nArg : Infinity
  const out = resolve(homedir(), ".kun/machine/category-candidates.jsonl")
  const repoRoot = resolve(new URL("..", import.meta.url).pathname)
  const rel = relative(repoRoot, out)
  if (rel === "" || (!rel.startsWith("..") && !isAbsolute(rel))) {
    console.error(`refusing to write inside the repo: ${out}`)
    process.exit(1)
  }
  // A first message (full mode) is the one whose enhanced prompt differs from what was typed; a reply or a filled formula is recorded as it came.
  const seen = new Set<string>()
  const rows: { text: string; guess: string; category: string }[] = []
  for (const l of readLedger()) {
    if (typeof l.raw !== "string" || l.enhanced === l.corrected || l.enhanced === l.raw) continue
    const text = redact((splitReferences(l.raw)?.body ?? l.raw).trim())
    if (!text || seen.has(text)) continue
    seen.add(text)
    rows.push({ text, guess: typeof l.category === "string" ? l.category : "", category: "" })
    if (rows.length >= limit) break
  }
  mkdirSync(join(homedir(), ".kun/machine"), { recursive: true })
  writeFileSync(out, rows.map((r) => JSON.stringify(r)).join("\n") + (rows.length ? "\n" : ""))
  console.log(`candidates: ${rows.length} redacted first messages -> ${out} (label \`category\` by hand; nothing is committed)`)
  process.exit(0)
}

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

if (existsSync(ledgerPath)) {
  const lines = readLedger()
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
