// Regenerates src/components/gate/packs.fixture.json from the live department packs in kun.
//   KUN_DIR=/path/to/kun node scripts/gate-fixture.mjs      (default /Users/abdout/kun)
// Mirrors the Rust side (gate/mod.rs `packs` + `pack_in` + `formulas_of`, pack/mod.rs `info_in`),
// reduced to the fields the gate scores: keywords, items, repos, routes, formulas, sub_rules, lead. Deterministic:
// departments sorted by name (those with a prompt.md), formulas sorted by id, array order kept as written.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const kun = process.env.KUN_DIR || "/Users/abdout/kun"
const out = join(dirname(fileURLToPath(import.meta.url)), "../src/components/gate/packs.fixture.json")
const validName = (n) => typeof n === "string" && /^[a-z0-9][a-z0-9-]*$/.test(n)
const validFormulaId = (n) => typeof n === "string" && /^[a-z0-9][a-z0-9._-]*$/.test(n)
const strings = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : [])
const clean = (v) => strings(v).map((s) => s.trim()).filter((s) => s && s.length <= 64)
const nonEmpty = (s) => (typeof s === "string" && s.trim() ? s.trim() : null)

/** The JSON header between the first two `---` lines of a formula file, and what follows. */
function formulaFile(raw) {
  if (!raw.startsWith("---")) return null
  const rest = raw.slice(3).replace(/^[\r\n]+/, "")
  const end = rest.indexOf("\n---")
  if (end < 0) return null
  try {
    const header = JSON.parse(rest.slice(0, end))
    const after = raw.slice(3)
    const at = after.indexOf("\n---")
    return { header, body: after.slice(at + 4).trim() }
  } catch {
    return null
  }
}

function formulasOf(dept) {
  const dir = join(kun, "departments", dept, "formulas")
  if (!existsSync(dir)) return []
  const list = []
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".md"))) {
    const parsed = formulaFile(readFileSync(join(dir, f), "utf8"))
    const id = parsed && typeof parsed.header.id === "string" ? parsed.header.id.trim() : ""
    if (!parsed || !validFormulaId(id)) continue
    list.push({
      id,
      route: nonEmpty(parsed.header.route),
      triggers: { en: strings(parsed.header.triggers?.en), ar: strings(parsed.header.triggers?.ar) },
      body: parsed.body,
    })
  }
  return list.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

/** The subs the gate picks by: name, words and formula ids (gate/mod.rs `subs_of`). */
function subsOf(raw) {
  return (Array.isArray(raw.subs) ? raw.subs : [])
    .filter((s) => s && validName(s.name))
    .map((s) => {
      const door = s.word === "door"
      const title = typeof s.title_ar === "string" ? s.title_ar.trim() : ""
      return {
        name: s.name,
        keywords: { en: strings(s.keywords?.en), ar: strings(s.keywords?.ar) },
        formulas: strings(s.formulas),
        ...(door ? { word: "door" } : {}),
        ...(door && title ? { title_ar: title } : {}),
      }
    })
}

function pack(dept) {
  const raw = JSON.parse(readFileSync(join(kun, "departments", dept, "pack.json"), "utf8"))
  const seen = new Set()
  const routes = []
  for (const r of Array.isArray(raw.routes) ? raw.routes : []) {
    if (!r || typeof r.id !== "string" || seen.has(r.id) || !["plan", "auto"].includes(r.mode)) continue
    seen.add(r.id)
    routes.push({
      id: r.id,
      mode: r.mode,
      lane: nonEmpty(r.lane),
      model: nonEmpty(r.model),
      effort: nonEmpty(r.effort),
      agent: nonEmpty(r.agent),
      suffix: typeof r.suffix === "string" ? r.suffix : "",
    })
  }
  const f = raw.formula && typeof raw.formula === "object" ? { ar: String(raw.formula.ar ?? "").trim(), en: String(raw.formula.en ?? "").trim() } : null
  return {
    department: dept,
    keywords: { en: clean(raw.keywords?.en), ar: clean(raw.keywords?.ar) },
    items: strings(raw.items),
    repos: strings(raw.repos).filter(validName),
    routes,
    default_route: routes.some((r) => r.id === raw.default_route) ? raw.default_route : (routes[0]?.id ?? null),
    constraints: strings(raw.constraints).map((s) => s.trim()).filter(Boolean),
    formula: f && (f.ar || f.en) ? f : null,
    lead: validName(raw.lead) ? raw.lead : null,
    formulas: formulasOf(dept),
    sub_rules: subsOf(raw),
  }
}

const depts = readdirSync(join(kun, "departments"))
  .filter((d) => validName(d) && existsSync(join(kun, "departments", d, "prompt.md")) && existsSync(join(kun, "departments", d, "pack.json")))
  .sort()
writeFileSync(out, JSON.stringify(depts.map(pack), null, 1) + "\n")
console.log(`gate-fixture: ${depts.length} packs from ${kun} -> ${out}`)
