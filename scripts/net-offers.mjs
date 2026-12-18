// Regenerates src/components/docs/stations/net-offers.fixture.ts: every department's quick actions and settings tabs, for the selects of
// the chat network in Docs. Read-only on kun: the packs' `quickActions`, and the tabs as kun's own station.mjs resolves them.
//   KUN_DIR=/path/to/kun node scripts/net-offers.mjs      (default /Users/abdout/kun; kun-sync.mjs runs it)
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const kun = process.env.KUN_DIR || "/Users/abdout/kun"
const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const out = join(root, "src/components/docs/stations/net-offers.fixture.ts")
const depts = JSON.parse(readFileSync(join(root, "src/components/gate/packs.fixture.json"), "utf8")).map((p) => p.department)

const list = (v) => (Array.isArray(v) && v.length ? v : undefined)
const read = (p) => JSON.parse(readFileSync(p, "utf8"))

/** The route each formula runs on, from the header of its file. */
function formulaRoute(dept, id) {
  const path = join(kun, "departments", dept, "formulas", `${id}.md`)
  if (!existsSync(path)) return undefined
  return /^\s*"route"\s*:\s*"([^"]+)"/m.exec(readFileSync(path, "utf8"))?.[1]
}

const actionsOf = (dept) =>
  (read(join(kun, "departments", dept, "pack.json")).quickActions ?? []).map((q) => ({
    id: q.id,
    label: { en: q.label_en, ar: q.label_ar },
    // What a tap does: opens a page, runs a tool of the pack, fills a ready request, or sends its prompt through the gate.
    kind: q.open ? "open" : q.exec ? "run" : q.formula ? "fill" : "prompt",
    route: q.route ?? (q.formula ? formulaRoute(dept, q.formula) : undefined),
    subs: list(q.subs),
    repos: list(q.repos),
  }))

function settings(dept, lang) {
  const raw = execFileSync("node", [join(kun, ".claude/scripts/station.mjs"), "settings", "--dept", dept, "--lang", lang, "--all", "--json"], { cwd: kun, encoding: "utf8", maxBuffer: 1 << 25 })
  const doc = JSON.parse(raw)
  if (doc.dept !== dept) throw new Error(`net-offers: asked for ${dept}, got ${doc.dept}`)
  return doc.tabs ?? []
}

function tabsOf(dept) {
  const ar = settings(dept, "ar")
  const both = (en, a) => ({ en: en.en, ar: a?.ar ?? en.ar })
  return settings(dept, "en").map((t) => {
    const a = ar.find((x) => x.id === t.id)
    const groups = (t.groups ?? []).map((g) => {
      const ag = a?.groups?.find((x) => x.key === g.key)
      // No film is open on the map, so a choice that needs one is left out, as the panel does.
      const options = g.options.filter((o) => o.when !== "film").map((o) => ({ id: o.value, label: both(o.label, ag?.options.find((x) => x.value === o.value)?.label) }))
      return { key: g.key, label: both(g.label, ag?.label), first: options.some((o) => o.id === g.default) ? g.default : options[0]?.id, options }
    })
    return { id: t.id, label: both(t.label, a?.label), when: t.when ?? undefined, groups: groups.filter((g) => g.options.length) }
  })
}

const offers = Object.fromEntries(depts.map((d) => [d, { actions: actionsOf(d), tabs: tabsOf(d) }]))
const rows = Object.entries(offers).map(([d, o]) => {
  const lines = (xs) => xs.map((x) => `      ${JSON.stringify(x)},`).join("\n")
  return `  ${d}: {\n    actions: [\n${lines(o.actions)}\n    ],\n    tabs: [\n${lines(o.tabs)}\n    ],\n  },`
})
writeFileSync(
  out,
  `// Written by scripts/net-offers.mjs from kun's packs. Never edit it: run \`pnpm kun:sync\`.\nimport type { Offers } from "../net-offers.ts"\n\nexport const OFFERS: Record<string, Offers> = {\n${rows.join("\n")}\n}\n`,
)
console.log(`net-offers: ${depts.map((d) => `${d} ${offers[d].actions.length}/${offers[d].tabs.length}`).join(", ")}`)
