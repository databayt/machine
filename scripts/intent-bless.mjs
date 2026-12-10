// intent-bless — fold what Rust's intent reader answers now back into src/components/intent/parity.fixture.json,
// after a deliberate pack change (a new or renamed sub-department). Read every DIFF the parity test prints first:
// the fixture is a golden, and blessing a bug makes it the truth.
//
//   INTENT_BLESS=/tmp/bless.jsonl cargo test --manifest-path machine/Cargo.toml --lib every_recorded_case_is_equal
//   node scripts/intent-bless.mjs /tmp/bless.jsonl
//
// The gate goldens built on those cases (line, enhance, settle) follow the same way, after the parity file:
//
//   GATE_BLESS=/tmp cargo test --manifest-path machine/Cargo.toml --lib gate::
//   node scripts/intent-bless.mjs --gate line /tmp/line.jsonl   (then enhance, settle)
//
// Only the answers that changed are rewritten, in the file's own key order; the rest keep their bytes.
import { readFileSync, writeFileSync } from "node:fs"

const FIXTURE = new URL("../src/components/intent/parity.fixture.json", import.meta.url)
const KEYS = ["gate", "task", "tokens", "correct", "skills"]
// Rust writes object keys sorted; compare by content so an unchanged case keeps its line
const canon = (v) => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x))

// `fresh`, with its keys in the order `old` had them (new keys last), so a rewritten answer diffs only where it changed
const ordered = (fresh, old) => {
  if (Array.isArray(fresh)) return fresh.map((x, i) => ordered(x, Array.isArray(old) ? old[i] : undefined))
  if (!fresh || typeof fresh !== "object") return fresh
  const keys = old && typeof old === "object" && !Array.isArray(old) ? Object.keys(old).filter((k) => k in fresh) : []
  for (const k of Object.keys(fresh)) if (!keys.includes(k)) keys.push(k)
  return Object.fromEntries(keys.map((k) => [k, ordered(fresh[k], old?.[k])]))
}

if (process.argv[2] === "--gate") {
  const name = process.argv[3]
  const file = new URL(`../src/components/gate/${name}.fixture.json`, import.meta.url)
  const outs = readFileSync(process.argv[4], "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l))
  let text = readFileSync(file, "utf8")
  const cases = JSON.parse(text)
  if (cases.length !== outs.length) throw new Error(`${name}: ${outs.length} answers for ${cases.length} cases`)
  // find `old` (written compactly) in the file as written, where a long answer may break its lines: search the text
  // with its newlines taken out, and map the hit back to the original offsets
  const find = (old, from) => {
    const map = []
    let flat = ""
    for (let i = from; i < text.length; i++) if (text[i] !== "\n") (map.push(i), (flat += text[i]))
    const at = flat.indexOf(old)
    return at < 0 ? null : { start: map[at], end: map[at + old.length - 1] + 1 }
  }
  let cursor = 0
  let changed = 0
  cases.forEach((c, n) => {
    const hit = find(JSON.stringify(c.out), cursor)
    if (outs[n] === null) {
      if (hit) cursor = hit.end
      return
    }
    if (!hit) throw new Error(`${name} case ${n}: its answer is not in the file as written, cannot rewrite in place`)
    const fresh = JSON.stringify(ordered(outs[n], c.out))
    text = text.slice(0, hit.start) + fresh + text.slice(hit.end)
    cursor = hit.start + fresh.length
    changed++
  })
  const check = JSON.parse(text)
  check.forEach((c, n) => {
    if (outs[n] !== null && canon(c.out) !== canon(outs[n])) throw new Error(`${name} case ${n} did not take`)
  })
  writeFileSync(file, text)
  console.log(`intent-bless: ${name}: ${changed} of ${cases.length} answers rewritten`)
  process.exit(0)
}

const blessed = readFileSync(process.argv[2], "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l))
const lines = readFileSync(FIXTURE, "utf8").split("\n")
const start = lines.indexOf('"cases":[') + 1
let at = 0
let changed = 0
for (let i = start; i < lines.length && at < blessed.length; i++) {
  const line = lines[i]
  if (!line.startsWith("{")) continue
  const comma = line.endsWith(",")
  const c = JSON.parse(comma ? line.slice(0, -1) : line)
  const b = blessed[at++]
  if (canon(c.in) !== canon(b.in)) throw new Error(`case ${at} out of step: ${c.in.raw}`)
  let dirty = false
  for (const k of KEYS) {
    if (canon(c[k]) !== canon(b.got[k])) {
      c[k] = ordered(b.got[k], c[k])
      dirty = true
    }
  }
  if (dirty) {
    lines[i] = JSON.stringify(c) + (comma ? "," : "")
    changed++
  }
}
if (at !== blessed.length) throw new Error(`${blessed.length - at} blessed cases had no line`)
writeFileSync(FIXTURE, lines.join("\n"))
console.log(`intent-bless: ${changed} of ${at} cases rewritten`)
