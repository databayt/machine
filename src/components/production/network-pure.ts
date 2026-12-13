// production — the Network tab as plain data: the line's graph (`video-network.mjs --json`) and the light of every node and
// road. Pure: no React, no IPC (node --test src/components/production/network-pure.test.ts). Tolerant like `film.ts`: a field
// kun adds or drops leaves a part out, it never throws.
//
//   glow  the route (brand > lane > stages > tools) of every film in progress, and of the lane the person tapped
//   light a stage's colour from the films' status: red failed, orange next, green done, grey not started
//   pulse the stage a run is working on now (the chat's open stage while busy, else the open film's next stage)
//   tools lit (ready here) · dark (a free tool this computer lacks) · amber (paid, not set up) · off (off the line)

import { type Film, type Light, lightOf } from "./film.ts"
import type { FilmSummary } from "./types.ts"

export interface L {
  en: string
  ar: string
}
export interface GStage {
  key: string
  n: number
  label: L
  gate: string | null
  tool: string
}
export interface GTool {
  id: string
  label: string
  kind: string
  paid: boolean
  state: "free" | "paid" | "off"
}
export interface GStep {
  stage: string
  skipped: boolean
  tool: string
  rungs: string[]
}
export interface GLane {
  id: string
  label: L
  purpose: string
}
export interface GBrand {
  id: string
  label: L
  ready: boolean
  lanes: string[]
}
export interface Graph {
  repos: { id: string; brand: string }[]
  brands: GBrand[]
  lanes: Record<string, GLane>
  stages: GStage[]
  tools: Record<string, GTool>
  /** `"<brand>/<lane>"` -> what a film of that lane does at each stage. */
  routes: Record<string, GStep[]>
}

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v)
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null)
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x !== "") : [])
const lab = (v: unknown, fallback: string): L => {
  const o = isObj(v) ? v : {}
  const en = str(o.en) ?? fallback
  return { en, ar: str(o.ar) ?? en }
}
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : [])

/** The graph the script prints. Null when it has no stage or no route (nothing to draw). */
export function parseGraph(raw: unknown): Graph | null {
  if (!isObj(raw)) return null
  const stages: GStage[] = []
  for (const s of list(raw.stages)) {
    const key = str(s.key)
    if (key) stages.push({ key, n: typeof s.n === "number" ? s.n : stages.length + 1, label: lab(s.label, key), gate: str(s.gate), tool: str(s.tool) ?? "" })
  }
  const tools: Record<string, GTool> = {}
  for (const t of list(raw.tools)) {
    const id = str(t.id)
    if (!id) continue
    const state = t.state === "off" ? "off" : t.state === "paid" || t.paid === true ? "paid" : "free"
    tools[id] = { id, label: str(t.label) ?? id, kind: str(t.kind) ?? "", paid: t.paid === true || state === "paid", state }
  }
  const lanes: Record<string, GLane> = {}
  for (const l of list(raw.lanes)) {
    const id = str(l.id)
    if (id) lanes[id] = { id, label: lab(l.label, id), purpose: str(l.purpose) ?? "" }
  }
  const brands: GBrand[] = []
  for (const b of list(raw.brands)) {
    const id = str(b.id)
    if (id) brands.push({ id, label: lab(b.label, id), ready: b.ready !== false, lanes: strs(b.lanes) })
  }
  const repos = list(raw.repos).flatMap((r) => (str(r.id) && str(r.brand) ? [{ id: str(r.id)!, brand: str(r.brand)! }] : []))
  const routes: Record<string, GStep[]> = {}
  if (isObj(raw.routes))
    for (const [k, v] of Object.entries(raw.routes)) {
      if (!Array.isArray(v)) continue
      routes[k] = v.filter(isObj).flatMap((s) => (str(s.stage) ? [{ stage: str(s.stage)!, skipped: s.skipped === true, tool: str(s.tool) ?? "", rungs: strs(s.rungs) }] : []))
    }
  return stages.length && Object.keys(routes).length ? { repos, brands, lanes, stages, tools, routes } : null
}

/** The brand a repo's films are made for: the graph's repo row, else a brand of the same name. */
export function brandOfRepo(g: Graph, repo: string): GBrand | null {
  const id = g.repos.find((r) => r.id === repo)?.brand ?? repo
  return g.brands.find((b) => b.id === id) ?? null
}

/** The lane of a film: its slug (`tutorial-finance`) starts with the lane id; the longest id wins (`whats-new` over `whats`). */
export function laneOfFilm(slug: string, laneIds: readonly string[]): string | null {
  let best: string | null = null
  for (const l of laneIds) if ((slug === l || slug.startsWith(`${l}-`)) && (!best || l.length > best.length)) best = l
  return best
}

const TERMINAL = /^(approved|published|done|complete|completed|archived|shipped|cancelled|canceled)$/i
/** A film still on the line. */
export const inProgress = (f: Pick<FilmSummary, "status">): boolean => !TERMINAL.test(f.status.trim())

/** The film's light at every stage: its full status when it was read, else the list row's `next` (everything before it is done). */
export function filmLights(f: FilmSummary, film: Film | null | undefined, keys: readonly string[]): Map<string, Light> {
  const out = new Map<string, Light>()
  if (film) {
    for (const k of keys) {
      const s = film.stages.find((x) => x.name === k)
      out.set(k, s ? lightOf(s, film.next?.name === k) : "grey")
    }
    return out
  }
  const at = f.next ? keys.indexOf(f.next) : -1
  keys.forEach((k, i) => out.set(k, at < 0 ? "grey" : i < at ? "green" : i === at ? "orange" : "grey"))
  return out
}

const RANK: Record<Light, number> = { grey: 0, green: 1, orange: 2, red: 3 }
const worse = (a: Light, b: Light): Light => (RANK[b] > RANK[a] ? b : a)

export type ToolLight = "lit" | "dark" | "amber" | "off"

/** A tool's light on this computer. `ready` is the paid tools' set-up state (null when it could not be read); a free tool counts as ready unless named false. */
export function toolLight(t: GTool, ready: Record<string, boolean> | null): ToolLight {
  if (t.state === "off") return "off"
  if (t.paid) return ready?.[t.id] === true ? "lit" : "amber"
  return ready?.[t.id] === false ? "dark" : "lit"
}

export interface StageLit {
  key: string
  n: number
  label: L
  gate: string | null
  light: Light
  glow: boolean
  pulse: boolean
  /** The films whose route runs through this stage. */
  films: number
}
export interface LaneLit {
  id: string
  label: L
  glow: boolean
  picked: boolean
  films: number
}
export interface ToolLitNode {
  id: string
  label: string
  light: ToolLight
  glow: boolean
  pulse: boolean
}
export interface Road {
  /** `brand:x`, `lane:x`, `stage:x` or `tool:x`. */
  from: string
  to: string
  kind: "lane" | "spine" | "tool" | "rung"
  glow: boolean
  pulse: boolean
  light: Light
}
export interface Lit {
  brand: { id: string; label: L; ready: boolean; glow: boolean }
  lanes: LaneLit[]
  stages: StageLit[]
  tools: ToolLitNode[]
  roads: Road[]
}

export interface LitInput {
  graph: Graph
  repo: string
  films: readonly FilmSummary[]
  /** Full statuses by film id (the ones that were read); a film without one is lit from its list row. */
  films_status: Readonly<Record<string, Film | null | undefined>>
  /** The open film (it always counts as in progress while it is not finished, and drives the busy fallback). */
  selected: string | null
  /** Paid tools' set-up state by id; null when unknown. */
  ready: Record<string, boolean> | null
  busy: boolean
  /** The stage the chat has open, with its film. */
  open: { film: string; stage: string } | null
  /** The lane the person tapped (shows its route, composes nothing). */
  picked: string | null
}

/** The stage a run pulses: the open stage chat's while busy, else the open film's next stage. */
export function pulseStage(i: Pick<LitInput, "busy" | "open" | "selected" | "films" | "films_status">): string | null {
  if (!i.busy) return null
  if (i.open) return i.open.stage
  const f = i.selected ? i.films_status[i.selected] : null
  if (f?.next) return f.next.name
  return i.films.find((x) => x.id === i.selected)?.next ?? null
}

/** The light of every node and road of the repo's brand. Null when the repo has no brand in the graph. */
export function lightUp(i: LitInput): Lit | null {
  const { graph: g } = i
  const brand = brandOfRepo(g, i.repo)
  if (!brand) return null
  const keys = g.stages.map((s) => s.key)
  const pulse = pulseStage(i)
  const live = i.films.filter((f) => inProgress(f) || f.id === i.selected)
  // Per stage: the worst light over the films, and which lanes' routes the films walk.
  const light = new Map<string, Light>(keys.map((k) => [k, "grey"]))
  const laneFilms = new Map<string, number>()
  for (const f of live) {
    const lights = filmLights(f, i.films_status[f.id], keys)
    for (const [k, v] of lights) light.set(k, worse(light.get(k) ?? "grey", v))
    const lane = laneOfFilm(f.slug, brand.lanes)
    if (lane) laneFilms.set(lane, (laneFilms.get(lane) ?? 0) + 1)
  }
  const glowLanes = new Set<string>([...laneFilms.keys(), ...(i.picked && brand.lanes.includes(i.picked) ? [i.picked] : [])])
  const stageFilms = new Map<string, number>()
  const glowStage = new Set<string>()
  const glowTool = new Set<string>()
  const spineGlow = new Set<string>()
  const toolRoads = new Map<string, Road>()
  const laneRoads: Road[] = []
  const stageOf = new Map(g.stages.map((s) => [s.key, s]))
  const roadLight = (k: string): Light => light.get(k) ?? "grey"
  for (const lane of glowLanes) {
    const steps = (g.routes[`${brand.id}/${lane}`] ?? []).filter((s) => !s.skipped)
    if (!steps.length) continue
    laneRoads.push({ from: `lane:${lane}`, to: `stage:${steps[0]!.stage}`, kind: "lane", glow: true, pulse: false, light: roadLight(steps[0]!.stage) })
    steps.forEach((s, n) => {
      glowStage.add(s.stage)
      stageFilms.set(s.stage, (stageFilms.get(s.stage) ?? 0) + (laneFilms.get(lane) ?? 0))
      if (n > 0) spineGlow.add(`${steps[n - 1]!.stage}>${s.stage}`)
      const tool = s.tool || stageOf.get(s.stage)?.tool || ""
      if (tool) {
        glowTool.add(tool)
        toolRoads.set(`${s.stage}>${tool}`, { from: `stage:${s.stage}`, to: `tool:${tool}`, kind: "tool", glow: true, pulse: pulse === s.stage, light: roadLight(s.stage) })
      }
      for (const r of s.rungs) if (r !== tool && !toolRoads.has(`${s.stage}>${r}`)) toolRoads.set(`${s.stage}>${r}`, { from: `stage:${s.stage}`, to: `tool:${r}`, kind: "rung", glow: false, pulse: false, light: "grey" })
    })
  }
  // The tools on the map: every rung of every route of this brand, in the order they appear.
  const shown: string[] = []
  const add = (id: string) => id && g.tools[id] && !shown.includes(id) && shown.push(id)
  for (const lane of brand.lanes) for (const s of g.routes[`${brand.id}/${lane}`] ?? []) if (!s.skipped) [s.tool, ...s.rungs].forEach(add)
  for (const s of g.stages) add(s.tool)
  const pulseTool = pulse ? (stageOf.get(pulse)?.tool ?? "") : ""
  const roads: Road[] = [
    ...brand.lanes.filter((l) => g.lanes[l]).map((l): Road => ({ from: `brand:${brand.id}`, to: `lane:${l}`, kind: "lane", glow: glowLanes.has(l), pulse: false, light: "grey" })),
    ...laneRoads,
    ...g.stages.slice(1).map((s, n): Road => {
      const from = g.stages[n]!.key
      return { from: `stage:${from}`, to: `stage:${s.key}`, kind: "spine", glow: spineGlow.has(`${from}>${s.key}`), pulse: pulse === s.key, light: roadLight(s.key) === "red" || roadLight(from) === "red" ? "red" : roadLight(s.key) }
    }),
    ...toolRoads.values(),
  ].filter((r) => r.kind !== "rung" || shown.includes(r.to.slice(5)))
  return {
    brand: { id: brand.id, label: brand.label, ready: brand.ready, glow: glowLanes.size > 0 },
    lanes: brand.lanes.filter((l) => g.lanes[l]).map((l) => ({ id: l, label: g.lanes[l]!.label, glow: glowLanes.has(l), picked: i.picked === l, films: laneFilms.get(l) ?? 0 })),
    stages: g.stages.map((s) => ({ key: s.key, n: s.n, label: s.label, gate: s.gate, light: roadLight(s.key), glow: glowStage.has(s.key), pulse: pulse === s.key, films: stageFilms.get(s.key) ?? 0 })),
    tools: shown.map((id) => ({ id, label: g.tools[id]!.label, light: toolLight(g.tools[id]!, i.ready), glow: glowTool.has(id), pulse: id === pulseTool })),
    roads,
  }
}
