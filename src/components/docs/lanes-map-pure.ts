// docs/lanes-map-pure — the lanes as the map draws them (production/network-pure.ts `Lit`): your request, the lanes, the layers it
// passes and the tools, with the picked lane's road lit. No React.
import type { Lit, Road } from "../production/network-pure.ts"
import { LANES, LAYERS, MAP_TOOLS } from "./stations/lanes-table.ts"

const road = (from: string, to: string, kind: Road["kind"], glow: boolean): Road => ({ from, to, kind, glow, pulse: false, light: "grey" })

export function litLanes(picked: string): Lit {
  const lane = LANES.find((l) => l.id === picked) ?? LANES[0]!
  const last = LAYERS[LAYERS.length - 1]!.id
  return {
    brand: { id: "request", label: { en: "Your request", ar: "طلبك" }, ready: true, glow: true },
    lanes: LANES.map((l) => ({ id: l.id, label: l.label, glow: l.id === lane.id, picked: l.id === lane.id, films: 0 })),
    stages: LAYERS.map((s, n) => ({ key: s.id, n: n + 1, label: s.label, gate: s.id === "you" ? "you" : null, light: "grey", glow: true, pulse: false, films: 0 })),
    tools: MAP_TOOLS.map((t) => ({ id: t.id, label: t.label.en, light: "lit", glow: lane.tools.includes(t.id), pulse: false })),
    roads: [
      ...LANES.map((l) => road("brand:request", `lane:${l.id}`, "lane", l.id === lane.id)),
      road(`lane:${lane.id}`, `stage:${LAYERS[0]!.id}`, "lane", true),
      ...LAYERS.slice(1).map((s, n) => road(`stage:${LAYERS[n]!.id}`, `stage:${s.id}`, "spine", true)),
      ...lane.tools.map((t) => road(`stage:${last}`, `tool:${t}`, "tool", true)),
    ],
  }
}
