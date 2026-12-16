// docs/passes-map-pure — one scenario as the map draws it (production/network-pure.ts `Lit`): your message, the scenarios, the passes in
// the order the code runs them and the places the words reach. A pass that does not run is dark. No React.
import type { Lit, Road } from "../production/network-pure.ts"
import { SCENARIOS, type Scenario } from "./stations/passes-scenarios.ts"
import { NETS, PASSES, type Net, type Pass } from "./stations/passes-table.ts"

const road = (from: string, to: string, kind: Road["kind"], glow: boolean): Road => ({ from, to, kind, glow, pulse: false, light: "grey" })

export const sceneOf = (picked: string): Scenario => SCENARIOS.find((s) => s.id === picked) ?? SCENARIOS[0]!

/** The passes that run, in order, each with the places it reaches. */
export const litPasses = (s: Scenario): { pass: Pass; nets: Net[] }[] =>
  PASSES.filter((p) => s.on[p.id]).map((pass) => ({ pass, nets: NETS.filter((n) => s.on[pass.id]!.includes(n.id)) }))

/** The passes that do not run. */
export const darkPasses = (s: Scenario): Pass[] => PASSES.filter((p) => !s.on[p.id])

/** The places outside this computer the scenario reaches. */
export const leaves = (s: Scenario): Net[] => NETS.filter((n) => !n.local && litPasses(s).some((l) => l.nets.includes(n)))

export function litScenario(picked: string): Lit {
  const s = sceneOf(picked)
  const lit = litPasses(s)
  const reached = new Set(lit.flatMap((l) => l.nets.map((n) => n.id)))
  return {
    brand: { id: "message", label: { en: "Your message", ar: "رسالتك" }, ready: true, glow: true },
    lanes: SCENARIOS.map((x) => ({ id: x.id, label: x.label, glow: x.id === s.id, picked: x.id === s.id, films: 0 })),
    stages: PASSES.map((p, n) => ({ key: p.id, n: n + 1, label: p.label, gate: null, light: s.on[p.id] ? "green" : "grey", glow: !!s.on[p.id], pulse: false, films: 0 })),
    tools: NETS.map((n) => ({ id: n.id, label: n.label.en, light: reached.has(n.id) ? "lit" : "dark", glow: reached.has(n.id), pulse: false })),
    roads: [
      ...SCENARIOS.map((x) => road("brand:message", `lane:${x.id}`, "lane", x.id === s.id)),
      road(`lane:${s.id}`, `stage:${lit[0]!.pass.id}`, "lane", true),
      // From each pass that runs to the next one that does: the line goes on behind a dark pass.
      ...lit.slice(1).map((l, n) => road(`stage:${lit[n]!.pass.id}`, `stage:${l.pass.id}`, "spine", true)),
      ...lit.flatMap((l) => l.nets.map((n) => road(`stage:${l.pass.id}`, `tool:${n.id}`, "tool", true))),
    ],
  }
}
