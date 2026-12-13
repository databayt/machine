// production — what the strip reads, as plain data. Pure: no React, no IPC (node --test src/components/production/film.test.ts).
// Every parser is tolerant: a field kun adds or drops never throws, it just leaves the part out.

import { isFilmFormula } from "../pack/formula-id.ts"
import type { FilmSummary } from "./types.ts"

/** The line's 14 stages, in order. */
export const STAGES = ["request", "research", "brief", "script", "storyboard", "assets", "visual", "audio", "edit", "render", "qa", "approval", "cdn", "publish"] as const
export type StageName = (typeof STAGES)[number]

export interface Stage {
  /** 1-based, the number the line prints (`07`). */
  n: number
  name: string
  done: boolean
  file: string | null
  at: string | null
  /** Variants that have this stage done, when the status carries a variant grid. */
  variants: { done: number; total: number } | null
  /** The stage or one of its variants failed (a QA fail): the red light. */
  failed: boolean
  /** The stage has a lock in the film's ledger (`status --json -> locks`). */
  locked: boolean
}

/** A stage's light: green done, orange next, red failed, grey not started. */
export type Light = "green" | "orange" | "red" | "grey"
export function lightOf(stage: Stage, isNext: boolean): Light {
  if (stage.failed) return "red"
  if (stage.done) return "green"
  return isNext ? "orange" : "grey"
}

export interface Gate {
  name: string
  signed: boolean
  by: string | null
  at: string | null
}

export interface Film {
  id: string
  title: string
  brand: string
  /** The brand's on-screen identity (`balqalam`), falling back to the brand. */
  identity: string
  version: string
  status: string
  slug: string
  stages: Stage[]
  next: Stage | null
  gates: Gate[]
  variants: string[]
  /** The language of the focus variant (`sd-ar` -> `ar`), when there is one. */
  lang: string | null
}

export type Obj = Record<string, unknown>
export const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v)
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null)
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [])

const DONE_WORDS = new Set(["done", "approved", "complete", "completed", "ok", "pass", "passed", "signed", "published", "yes"])
/** A stage or gate cell: true, a done-ish word, or an object with a done-ish `status`. */
export function isDone(v: unknown): boolean {
  if (v === true) return true
  if (typeof v === "string") return DONE_WORDS.has(v.toLowerCase())
  if (isObj(v)) {
    if (v.done === true) return true
    const s = str(v.status)
    return s ? DONE_WORDS.has(s.toLowerCase()) : false
  }
  return false
}

/** `hogwarts-intro-introduction-v001` -> `intro-introduction`: the id without its brand and version. */
export function slugOf(id: string, brand = ""): string {
  let s = id.replace(/-v\d+$/i, "")
  if (brand && s.startsWith(`${brand}-`)) s = s.slice(brand.length + 1)
  else s = s.replace(/^[a-z0-9]+-/, "")
  return s || id
}

/** The film the strip opens on: the most recently updated (the list is already newest first). */
export function defaultFilm(films: readonly FilmSummary[], keep?: string | null): string | null {
  if (keep && films.some((f) => f.id === keep)) return keep
  return films[0]?.id ?? null
}

/** The stages of a status, in line order: a map (`{ request: true }` or `{ request: { status, file, at } }`) or a list of `{ name, … }`. */
function stageCells(raw: unknown): Map<string, unknown> {
  const out = new Map<string, unknown>()
  if (Array.isArray(raw)) {
    for (const s of raw) {
      if (!isObj(s)) continue
      const name = str(s.name) ?? str(s.stage) ?? str(s.id)
      if (name) out.set(name, s)
    }
  } else if (isObj(raw)) for (const [k, v] of Object.entries(raw)) out.set(k, v)
  return out
}

/** Per-stage variant counts from a grid `{ "sd-ar": { audio: "done" } }` or a list `[{ id, stages: {…} }]`. */
function variantGrid(raw: unknown): { ids: string[]; cells: Map<string, Map<string, unknown>> } {
  const ids: string[] = []
  const cells = new Map<string, Map<string, unknown>>()
  const put = (id: string, stages: unknown) => {
    ids.push(id)
    cells.set(id, stageCells(stages))
  }
  if (Array.isArray(raw)) {
    for (const v of raw) {
      if (typeof v === "string") ids.push(v)
      else if (isObj(v)) {
        const id = str(v.id) ?? str(v.variant)
        if (id) put(id, v.stages ?? v.status)
      }
    }
  } else if (isObj(raw)) for (const [id, stages] of Object.entries(raw)) put(id, stages)
  return { ids, cells }
}

/** The gates: a map (`{ look: null, script: { by, at } }`) or a list of `{ name, … }`. */
export function parseGates(raw: unknown): Gate[] {
  const cells = stageCells(raw)
  const gates: Gate[] = []
  for (const [name, v] of cells) {
    const o = isObj(v) ? v : null
    gates.push({ name, signed: isDone(v) || !!str(o?.by), by: str(o?.by) ?? (typeof v === "string" && !DONE_WORDS.has(v.toLowerCase()) ? v : null), at: str(o?.at) })
  }
  return gates
}

/** One film's status: tolerant of the shape. Null when it carries no id. */
export function parseStatus(raw: unknown): Film | null {
  if (!isObj(raw)) return null
  const id = str(raw.id)
  if (!id) return null
  const brand = str(raw.brand) ?? ""
  const cells = stageCells(raw.stages)
  const grid = variantGrid(raw.variantGrid ?? raw.grid ?? raw.variants)
  const locks = isObj(raw.locks) ? raw.locks : {}
  const listed = new Map<string, Obj>(Array.isArray(raw.stage_list) ? raw.stage_list.filter(isObj).flatMap((s) => (str(s.name) ?? str(s.stage) ? [[(str(s.name) ?? str(s.stage))!, s] as [string, Obj]] : [])) : [])
  const stages: Stage[] = []
  const known = [...STAGES, ...[...cells.keys()].filter((k) => !(STAGES as readonly string[]).includes(k))]
  for (const name of known) {
    const cell = cells.get(name)
    const o = isObj(cell) ? cell : null
    let variants: Stage["variants"] = null
    if (grid.cells.size > 0) {
      const have = [...grid.cells.values()].filter((m) => m.has(name))
      if (have.length > 0) variants = { done: have.filter((m) => isDone(m.get(name))).length, total: grid.ids.length }
    }
    const failedVariant = [...grid.cells.values()].some((m) => m.get(name) === "failed")
    const failed = str(o?.status) === "failed" || cell === "failed" || failedVariant
    const locked = !!locks[name] || listed.get(name)?.locked === true || o?.locked === true
    stages.push({ n: stages.length + 1, name, done: isDone(cell), file: str(o?.file), at: str(o?.at), variants, failed, locked })
  }
  const nextName = str(raw.next)
  const next = (nextName ? stages.find((s) => s.name === nextName) : null) ?? stages.find((s) => !s.done) ?? null
  const focus = strs(raw.focus)[0] ?? str(raw.focus) ?? ""
  return {
    id,
    title: str(raw.title) ?? id,
    brand,
    identity: str(raw.identity) ?? brand,
    version: str(raw.version) ?? "",
    status: str(raw.status) ?? "",
    slug: str(raw.slug) ?? slugOf(id, brand),
    stages,
    next,
    gates: parseGates(raw.gates),
    variants: grid.ids,
    lang: /-(ar|en)$/.exec(focus)?.[1] ?? null,
  }
}

/** The stage a human gate signs off, by the line's convention: script review, the look review, the version approval, publish. */
export const GATE_STAGE: Record<string, string> = { script: "script", look: "visual", version: "approval", publish: "publish" }

/** The gate that sits on a stage row, if any. */
export function gateOf(film: Film, stage: string): Gate | null {
  return film.gates.find((g) => GATE_STAGE[g.name] === stage) ?? null
}

// ---- formulas -----------------------------------------------------------------------------------

/**
 * The formula a stage row fills the composer with: the one in kun's formula list whose header names this stage
 * (`when.stage`), with the id exactly as the list gave it. Only with no list (an app outside Tauri, or a list that
 * could not be read) the old layout's `video.stage.<name>` stands in.
 */
export function stageFormula(name: string, list?: readonly { id: string; stage?: string | null }[] | null): string {
  return list?.find((f) => f.stage === name)?.id ?? `video.stage.${name}`
}

// Formulas that work on an existing film take the selected film as `project` (`isFilmFormula`); `video.production.plan` starts a new one and does not.

/**
 * The slots a fill gets: the caller's own, plus the selected film as `project` for a formula on an existing film, plus
 * the attached video as `source` (a formula without that slot ignores it). The caller's own values win.
 */
export function fillSlots(
  id: string,
  set: Record<string, string> = {},
  known: { project?: string | null; source?: string | null; video?: Record<string, string> | null } = {},
): Record<string, string> {
  // The film's Format/Style settings go to every video formula; an explicit slot still wins.
  const out = known.video && id.startsWith("video.") ? { ...known.video, ...set } : { ...set }
  if (known.project && !out.project && isFilmFormula(id)) out.project = known.project
  if (known.source && !out.source) out.source = known.source
  return out
}

/** `source` joins the slots when the formula declares it and a video was attached. */
export function withSource(set: Record<string, string>, source: string | null | undefined): Record<string, string> {
  return source ? { ...set, source } : set
}
