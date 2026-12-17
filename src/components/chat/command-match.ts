// chat — where a message can run and what "/model", "/effort", "/agent" and "/ask" name: the lanes and their models, the picks,
// and the matchers. Pure: no React, no IPC (node --test src/components/chat/command.test.ts).
import { familyOf, modelName } from "./model-pure.ts"
import { ALIASES, KUN, isFable, laneOf, safePickValue, type Target, type TargetRow } from "./target-pure.ts"

export interface ModelInfo {
  id: string
  name: string
}

/** What `plugin:driver|driver_models` answers (the frozen interface; the generated type replaces this one). */
export interface DriverModelsLike {
  kind: string
  models: ModelInfo[]
  free_text: boolean
  efforts: string[]
}

/** What `plugin:chat|run_state` answers (frozen interface). */
export interface RunStateLike {
  driver: string
  driver_locked: boolean
  free_route: string | null
  pinned_model: string | null
  /** The mode a chat starts in, and whether this profile may run in bypass (absent on an older app). */
  permission?: string
  bypass_allowed?: boolean
}

/** One place a message can run: Kun, a code agent, or a chat-model seat, with what it offers. */
export interface Lane {
  target: Target
  name: string
  group: TargetRow["group"]
  /** The models read for it; null = not read yet. */
  models: ModelInfo[] | null
  /** A model name may be typed (Hermes). */
  freeText: boolean
  efforts: string[]
}

/** The driver kind a target runs on, for `driver_models` (Kun is Claude); null for a seat. */
export const driverOf = (target: Target): string | null => (target === KUN ? "claude" : target.startsWith("agent:") ? target.slice(6) : null)

/** A provider's path is not part of a model's name: "cloudflare-workers-ai/@cf/openai/gpt-oss-120b" is shown as "gpt-oss-120b". The id stays whole. */
const shortName = (name: string): string => name.slice(name.lastIndexOf("/") + 1) || name

const cleanModels = (m: ModelInfo[] | undefined): ModelInfo[] =>
  (m ?? []).filter((x) => x && typeof x.id === "string" && safePickValue(x.id) && !isFable(x.name)).map((x) => ({ id: x.id, name: shortName(x.name || x.id) }))

/** The lanes of the target rows, each with its read models. A model read that failed leaves `models` null. */
export function buildLanes(rows: readonly TargetRow[], read: Readonly<Record<string, DriverModelsLike | null | undefined>>): Lane[] {
  return rows.map((r) => {
    const kind = driverOf(r.target)
    const dm = kind ? read[kind] : null
    return {
      target: r.target,
      name: r.name,
      group: r.group,
      // The app sends Claude's families bare ("Opus"); they are shown with their version, as the chip shows them.
      models: dm ? cleanModels(dm.models).map((m) => (kind === "claude" && familyOf(m.id) === m.id ? { ...m, name: modelName(m.id) } : m)) : null,
      freeText: !!dm?.free_text,
      efforts: (dm?.efforts ?? []).filter((e) => !!safePickValue(e)),
    }
  })
}

/** Words a lane is called by: its row name, its id, and the aliases a person says. */
export function laneWords(l: Lane): string[] {
  const id = l.target === KUN ? "kun" : l.target.slice(l.target.indexOf(":") + 1)
  // "claude" belongs to Claude Code alone: Kun is "kun", so a bare "claude" names one lane.
  return [...new Set([l.name.toLowerCase(), id, ...(ALIASES[l.target] ?? [])])]
}

/** One thing `/model` can pick: a lane (its own model stays), or a lane's model. */
export interface Choice {
  target: Target
  /** null with `keep`: the lane alone. */
  model: string | null
  keep: boolean
  label: string
  /** The lane's name. */
  lane: string
  /** The shortest text that picks exactly this: what the menu writes. */
  handle: string
}

export const key = (s: string) => s.toLowerCase().replace(/[\s._\-:/]+/g, "")

/** Every pick, lane by lane. Claude Code's models are Kun's (the same list): they are listed once, under Kun. */
export function buildChoices(lanes: readonly Lane[]): Choice[] {
  const out: Choice[] = []
  for (const l of lanes) {
    const w = laneWords(l)
    out.push({ target: l.target, model: null, keep: true, label: l.name, lane: l.name, handle: w[1] ?? w[0]! })
    if (l.target === "agent:claude") continue
    for (const m of l.models ?? []) out.push({ target: l.target, model: m.id, keep: false, label: m.name, lane: l.name, handle: m.id })
  }
  // A handle that names two choices gets its lane in front.
  return out.map((c) => {
    const same = out.filter((o) => key(o.handle) === key(c.handle))
    if (same.length < 2 || c.keep) return c
    const lane = lanes.find((l) => l.target === c.target)
    return { ...c, handle: `${laneWords(lane!)[0] ?? ""} ${c.handle}`.trim() }
  })
}

export type ModelMatch =
  | { kind: "empty" }
  | { kind: "auto"; lane: Lane | null }
  | { kind: "fable" }
  | { kind: "bad" }
  | { kind: "pick"; choice: Choice }
  | { kind: "free"; lane: Lane; model: string }
  | { kind: "ambiguous"; choices: Choice[] }
  | { kind: "unknown" }

export const AUTO = /^(auto|default|تلقائي)$/i

/** What `/model <arg>` means: auto, one pick, a typed name for a free-text lane, a list of candidates, or nothing. */
export function matchModel(arg: string, lanes: readonly Lane[], choices: readonly Choice[]): ModelMatch {
  const q = arg.trim()
  if (!q) return { kind: "empty" }
  if (AUTO.test(q)) return { kind: "auto", lane: null }
  if (isFable(q)) return { kind: "fable" }
  let pool = choices
  let rest = q
  let restricted: Lane[] = []
  let codeLane: Lane | null = null
  const words = q.split(/\s+/)
  if (words.length > 1) {
    const w = words[0]!.toLowerCase()
    restricted = lanes.filter((l) => laneWords(l).includes(w))
    // Claude Code's models are listed under Kun: "claude opus" reads Kun's list and lands on Claude Code.
    const viaCode = restricted.some((l) => l.target === "agent:claude")
    if (viaCode) restricted = [...restricted, ...lanes.filter((l) => l.target === KUN)]
    if (restricted.length) {
      codeLane = viaCode ? lanes.find((l) => l.target === "agent:claude")! : null
      pool = choices.filter((c) => restricted.some((l) => l.target === c.target))
      rest = words.slice(1).join(" ")
    }
  }
  if (AUTO.test(rest) && restricted.length === 1) return { kind: "auto", lane: restricted[0]! }
  const k = key(rest)
  const names = (c: Choice) => [c.model, c.label, ...(c.keep ? laneWords(lanes.find((l) => l.target === c.target)!) : [])].filter((x): x is string => !!x).map(key)
  const uniq = (list: Choice[]) => list.filter((c, i) => list.findIndex((o) => o.target === c.target && o.model === c.model) === i)
  for (const hit of [uniq(pool.filter((c) => names(c).includes(k))), uniq(pool.filter((c) => names(c).some((n) => n.startsWith(k))))]) {
    if (hit.length === 1) return { kind: "pick", choice: codeLane && hit[0]!.target === KUN && hit[0]!.model ? { ...hit[0]!, target: codeLane.target, lane: codeLane.name } : hit[0]! }
    if (hit.length > 1) return { kind: "ambiguous", choices: hit }
  }
  const free = restricted.filter((l) => l.freeText)
  if (free.length === 1) {
    const v = safePickValue(rest)
    return v ? { kind: "free", lane: free[0]!, model: v } : { kind: "bad" }
  }
  return { kind: "unknown" }
}

/** Where a pick lands: a Claude model keeps Claude Code when that is the target; anything else goes to its own lane. */
export function landing(c: Choice, current: Target): Target {
  return c.target === KUN && c.model && laneOf(current) === "claude" ? current : c.target
}

export type EffortMatch = { kind: "empty" } | { kind: "auto" } | { kind: "none" } | { kind: "pick"; effort: string } | { kind: "ambiguous"; choices: string[] } | { kind: "unknown" }

/** What `/effort <arg>` means for a lane whose levels are `efforts` (none: this lane has no effort setting). */
export function matchEffort(arg: string, efforts: readonly string[]): EffortMatch {
  const q = arg.trim().toLowerCase()
  if (!efforts.length) return { kind: "none" }
  if (!q) return { kind: "empty" }
  if (AUTO.test(q)) return { kind: "auto" }
  const exact = efforts.filter((e) => e.toLowerCase() === q)
  if (exact.length === 1) return { kind: "pick", effort: exact[0]! }
  const pre = efforts.filter((e) => e.toLowerCase().startsWith(q))
  if (pre.length === 1) return { kind: "pick", effort: pre[0]! }
  return pre.length > 1 ? { kind: "ambiguous", choices: pre } : { kind: "unknown" }
}

export type AgentMatch = { kind: "pick"; row: TargetRow } | { kind: "ambiguous"; rows: TargetRow[] } | { kind: "unknown" }

export const rowWords = (r: TargetRow): string[] => [...new Set([r.name.toLowerCase(), r.target === KUN ? "kun" : r.target.slice(r.target.indexOf(":") + 1), ...(ALIASES[r.target] ?? [])])]

/** A row by name, alias, id or unique prefix ("cod" is Codex). Kun is a row too: `/agent kun` returns to it. */
export function matchRow(arg: string, rows: readonly TargetRow[]): AgentMatch {
  const k = key(arg)
  if (!k) return { kind: "unknown" }
  for (const hit of [rows.filter((r) => rowWords(r).some((w) => key(w) === k)), rows.filter((r) => rowWords(r).some((w) => key(w).startsWith(k)))]) {
    if (hit.length === 1) return { kind: "pick", row: hit[0]! }
    if (hit.length > 1) return { kind: "ambiguous", rows: hit }
  }
  return { kind: "unknown" }
}

/** `/ask <target> <prompt>`: the target is the longest name at the start (so "claude code" works), else the first word's unique prefix. */
export function splitAsk(arg: string, rows: readonly TargetRow[]): { row: TargetRow | null; word: string; prompt: string; ambiguous?: TargetRow[] } {
  const text = arg.trim()
  const lower = text.toLowerCase()
  const names: { name: string; row: TargetRow }[] = []
  for (const r of rows) for (const w of rowWords(r)) if (w.trim()) names.push({ name: w, row: r })
  names.sort((a, b) => b.name.length - a.name.length)
  for (const { name, row } of names) {
    if (lower === name || (lower.startsWith(name) && /\s/.test(lower[name.length]!))) return { row, word: text.slice(0, name.length), prompt: text.slice(name.length).trim() }
  }
  const first = text.split(/\s+/)[0] ?? ""
  const m = matchRow(first, rows)
  const prompt = text.slice(first.length).trim()
  if (m.kind === "pick") return { row: m.row, word: first, prompt }
  return { row: null, word: first, prompt, ambiguous: m.kind === "ambiguous" ? m.rows : undefined }
}
