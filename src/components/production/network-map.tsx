"use client"

import type { T } from "../support/parts"
import { copy } from "./config"
import type { Light } from "./film"
import type { Lit, Road, ToolLight } from "./network-pure"

// The map is one SVG in a fixed box (760 wide); the page scales it. Columns left to right (mirrored in Arabic):
// brand, lane, the 14 stages, tools. Roads are curves between node edges; only the routes that glow are drawn bright.
const W = 760
const COL = { brand: { x: 62, w: 104 }, lane: { x: 196, w: 120 }, stage: { x: 404, w: 188 }, tool: { x: 648, w: 160 } } as const
const NODE_H = 22
const TOP = 26
const PITCH = { stage: 34, tool: 24, lane: 34 }

const TEXT: Record<Light, string> = { green: "text-emerald-500", orange: "text-orange-500", red: "text-red-500", grey: "text-foreground/25" }
const FILL: Record<Light, string> = { green: "fill-emerald-500", orange: "fill-orange-500", red: "fill-red-500", grey: "fill-foreground/20" }
const TOOL_FILL: Record<ToolLight, string> = { lit: "fill-emerald-500", amber: "fill-amber-500", dark: "fill-foreground/20", off: "fill-transparent stroke-foreground/30" }

const STYLE = `
.kn-glow{filter:drop-shadow(0 0 3px currentColor)}
.kn-pulse{animation:kn-pulse 1.4s ease-in-out infinite}
.kn-flow{stroke-dasharray:4 6;animation:kn-flow .9s linear infinite}
@keyframes kn-pulse{0%,100%{opacity:1;filter:drop-shadow(0 0 2px currentColor)}50%{opacity:.6;filter:drop-shadow(0 0 9px currentColor)}}
@keyframes kn-flow{to{stroke-dashoffset:-20}}
@media (prefers-reduced-motion:reduce){.kn-pulse,.kn-flow{animation:none}}
`

interface Pos {
  cx: number
  cy: number
  w: number
}

/** Every node's centre and width; the x is mirrored for Arabic. */
function layout(lit: Lit, isAr: boolean): { pos: Map<string, Pos>; height: number } {
  const height = TOP + Math.max(lit.stages.length * PITCH.stage, lit.tools.length * PITCH.tool, lit.lanes.length * PITCH.lane) + 8
  const span = height - TOP - 8
  const x = (c: number) => (isAr ? W - c : c)
  const pos = new Map<string, Pos>()
  const column = (ids: string[], col: { x: number; w: number }) => ids.forEach((id, i) => pos.set(id, { cx: x(col.x), cy: TOP + (span * (i + 0.5)) / ids.length, w: col.w }))
  pos.set(`brand:${lit.brand.id}`, { cx: x(COL.brand.x), cy: TOP + span / 2, w: COL.brand.w })
  column(lit.lanes.map((l) => `lane:${l.id}`), COL.lane)
  column(lit.stages.map((s) => `stage:${s.key}`), COL.stage)
  column(lit.tools.map((t) => `tool:${t.id}`), COL.tool)
  return { pos, height }
}

function path(a: Pos, b: Pos, isAr: boolean): string {
  const s = isAr ? -1 : 1
  if (a.cx === b.cx) {
    // The stage spine: straight, from the lower edge of one node to the upper edge of the next.
    return `M${a.cx},${a.cy + NODE_H / 2} L${b.cx},${b.cy - NODE_H / 2}`
  }
  const x1 = a.cx + (s * a.w) / 2
  const x2 = b.cx - (s * b.w) / 2
  const m = (x1 + x2) / 2
  return `M${x1},${a.cy} C${m},${a.cy} ${m},${b.cy} ${x2},${b.cy}`
}

function RoadPath({ r, pos, isAr }: { r: Road; pos: Map<string, Pos>; isAr: boolean }) {
  const a = pos.get(r.from)
  const b = pos.get(r.to)
  if (!a || !b) return null
  const d = path(a, b, isAr)
  if (!r.glow) return <path d={d} fill="none" className={r.kind === "rung" ? "stroke-foreground/15" : "stroke-foreground/10"} strokeWidth={r.kind === "rung" ? 1 : 1.5} strokeDasharray={r.kind === "rung" ? "2 3" : undefined} />
  return (
    <g className={`${r.light === "grey" ? "text-foreground/60" : TEXT[r.light]} kn-glow`}>
      <path d={d} fill="none" stroke="currentColor" strokeWidth={r.light === "grey" ? 1.5 : 2} opacity={r.light === "grey" ? 0.7 : 0.9} className={r.pulse ? "kn-flow" : undefined} />
    </g>
  )
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
const press = (fn: () => void) => ({
  role: "button" as const,
  tabIndex: 0,
  // Keep focus in the chat box, as the other strip rows do.
  onMouseDown: (e: React.MouseEvent) => e.preventDefault(),
  onClick: fn,
  onKeyDown: (e: React.KeyboardEvent) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), fn()),
})

/** The map of one brand with every light: pure drawing, no state. */
export function NetworkMap({
  lit,
  isAr,
  t,
  canStage,
  onStage,
  onLane,
  heads,
  toolName,
}: {
  lit: Lit
  isAr: boolean
  t: T
  canStage: boolean
  onStage: (stage: string) => void
  onLane: (lane: string) => void
  /** For a map that is not the video line (the guide's lanes): its four column headings. */
  heads?: [string, string, string, string]
  /** And its tools' names; such a map says nothing about what is ready on this computer. */
  toolName?: (id: string) => string
}) {
  const { pos, height } = layout(lit, isAr)
  const l = (x: { en: string; ar: string }) => (isAr ? x.ar : x.en)
  const at = (id: string) => pos.get(id)!
  const drawn = [...lit.roads.filter((r) => !r.glow), ...lit.roads.filter((r) => r.glow)]
  const head = (col: { x: number }, text: string) => (
    <text key={text} x={isAr ? W - col.x : col.x} y={12} textAnchor="middle" className="fill-muted-foreground text-[10px]">
      {text}
    </text>
  )
  return (
    <svg viewBox={`0 0 ${W} ${height}`} className="w-full select-none font-sans" role="group" aria-label={t(copy.network)}>
      <style>{STYLE}</style>
      {[COL.brand, COL.lane, COL.stage, COL.tool].map((col, i) => head(col, heads?.[i] ?? t([copy.brand, copy.lane, copy.stage, copy.tool][i]!)))}
      {drawn.map((r) => (
        <RoadPath key={`${r.from}>${r.to}`} r={r} pos={pos} isAr={isAr} />
      ))}
      {(() => {
        const p = at(`brand:${lit.brand.id}`)
        return (
          <g className={lit.brand.glow ? "text-foreground kn-glow" : "text-foreground"} opacity={lit.brand.ready ? 1 : 0.5}>
            <rect x={p.cx - p.w / 2} y={p.cy - NODE_H / 2} width={p.w} height={NODE_H} rx={6} className="fill-muted" stroke="currentColor" strokeOpacity={lit.brand.glow ? 0.7 : 0.15} />
            <text x={p.cx} y={p.cy + 4} textAnchor="middle" className="fill-foreground text-[11px] font-medium">
              {l(lit.brand.label)}
            </text>
          </g>
        )
      })()}
      {lit.lanes.map((x) => {
        const p = at(`lane:${x.id}`)
        const name = `${l(x.label)}${x.films ? ` · ${x.films}` : ""}`
        return (
          <g key={x.id} {...press(() => onLane(x.id))} aria-pressed={x.picked} aria-label={name} className={`cursor-pointer text-foreground ${x.glow ? "kn-glow" : ""}`}>
            <rect x={p.cx - p.w / 2} y={p.cy - NODE_H / 2} width={p.w} height={NODE_H} rx={6} className={x.picked ? "fill-foreground" : "fill-muted"} stroke="currentColor" strokeOpacity={x.glow ? 0.7 : 0.12} />
            <text x={p.cx} y={p.cy + 4} textAnchor="middle" className={x.picked ? "fill-background text-[11px]" : x.glow ? "fill-foreground text-[11px] font-medium" : "fill-muted-foreground text-[11px]"}>
              {clip(name, 20)}
            </text>
          </g>
        )
      })}
      {lit.stages.map((x) => {
        const p = at(`stage:${x.key}`)
        const name = l(x.label)
        const status = x.light === "grey" ? "" : ` — ${t(copy[x.light])}`
        const side = isAr ? 1 : -1
        return (
          <g
            key={x.key}
            {...(canStage ? press(() => onStage(x.key)) : {})}
            aria-label={`${x.n} ${name}${status}${x.pulse ? ` — ${t(copy.working)}` : ""}`}
            className={`${TEXT[x.light === "grey" ? "grey" : x.light]} ${canStage ? "cursor-pointer" : ""} ${x.pulse ? "kn-pulse" : x.glow ? "kn-glow" : ""}`}
          >
            <title>{`${name}${x.gate ? ` · ${t(copy.gate)}: ${x.gate}` : ""}${status}`}</title>
            <rect x={p.cx - p.w / 2} y={p.cy - NODE_H / 2} width={p.w} height={NODE_H} rx={6} className="fill-background" stroke="currentColor" strokeOpacity={x.glow || x.light !== "grey" ? 0.85 : 0.15} />
            <circle cx={p.cx + side * (p.w / 2 - 10)} cy={p.cy} r={3.5} className={FILL[x.light]} />
            <text x={p.cx - side * 6} y={p.cy + 4} textAnchor="middle" className="fill-foreground text-[11px]">
              {`${String(x.n).padStart(2, "0")} ${clip(name, 16)}${x.gate ? " ◆" : ""}`}
            </text>
          </g>
        )
      })}
      {lit.tools.map((x) => {
        const p = at(`tool:${x.id}`)
        const side = isAr ? 1 : -1
        const status = copy[x.light === "lit" ? "toolLit" : x.light === "amber" ? "toolAmber" : x.light === "dark" ? "toolDark" : "toolOff"]
        const name = toolName?.(x.id)
        const said = name ?? `${x.id} — ${t(status)}`
        return (
          <g key={x.id} aria-label={said} className={`${x.light === "amber" ? "text-amber-500" : "text-emerald-500"} ${x.pulse ? "kn-pulse" : x.glow ? "kn-glow" : ""}`} opacity={x.light === "dark" || x.light === "off" ? 0.55 : 1}>
            <title>{name ?? `${x.label} — ${t(status)}`}</title>
            <rect x={p.cx - p.w / 2} y={p.cy - 9} width={p.w} height={18} rx={5} className="fill-background" stroke="currentColor" strokeOpacity={x.glow ? 0.8 : 0.12} strokeDasharray={x.light === "off" ? "3 2" : undefined} />
            <circle cx={p.cx + side * (p.w / 2 - 9)} cy={p.cy} r={3} className={TOOL_FILL[x.light]} />
            <text x={p.cx - side * 5} y={p.cy + 3.5} textAnchor="middle" className="fill-foreground text-[10px]" textDecoration={x.light === "off" ? "line-through" : undefined}>
              {clip(name ?? x.id, 22)}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
