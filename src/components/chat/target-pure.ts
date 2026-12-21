// chat — where a home-chat message goes: Kun (the default), a code agent, or a chat-model seat.
// Pure: no React, no IPC (node --test src/components/chat/target.test.ts).
import type { DriverKind } from "../driver/types.ts"
import { note } from "../intent/doing-pure.ts"

/** `kun` · `agent:<driver>` · `seat:<id>`. One string, so it persists as it is. */
export type Target = string

export const KUN: Target = "kun"
/** The lasting default, set only where the app says so (the model picker, the Models page). The old key also held every passing pick, so it is not read. */
export const TARGET_KEY = "kun.chat.default"

/** The code agents the picker offers, with the driver each runs on. */
export const AGENTS: { driver: Exclude<DriverKind, "free" | "web">; name: string }[] = [
  { driver: "claude", name: "Claude Code" },
  { driver: "codex", name: "Codex" },
  { driver: "agy", name: "Antigravity" },
  { driver: "opencode", name: "opencode" },
  { driver: "hermes", name: "Hermes" },
]

const SEAT_ID = /^[a-z0-9][a-z0-9-]{0,31}$/

/** What `ask` takes for a target: nothing for Kun, a driver for an agent, `web` plus the seat for a model. */
export function askArgs(target: Target | null | undefined): { driver?: DriverKind; seat?: string } {
  const t = target ?? KUN
  if (t.startsWith("agent:")) {
    const d = t.slice(6)
    return AGENTS.some((a) => a.driver === d) ? { driver: d as DriverKind } : {}
  }
  if (t.startsWith("seat:")) {
    const s = t.slice(5)
    return SEAT_ID.test(s) ? { driver: "web", seat: s } : {}
  }
  return {}
}

/** A stored value as a target: anything unknown is Kun. */
export function parseTarget(raw: string | null | undefined): Target {
  const t = (raw ?? "").trim()
  const a = askArgs(t)
  if (a.driver === "web") return `seat:${a.seat}`
  if (a.driver) return `agent:${a.driver}`
  return KUN
}

export interface TargetRow {
  target: Target
  name: string
  group: "kun" | "agent" | "seat"
}

/** The picker's rows: Kun, then the agents installed here, then the seats. `installed` null = not known yet: all agents. */
export function targetRows(installed: ReadonlySet<string> | null, seats: { id: string; name: string }[], kunName: string): TargetRow[] {
  return [
    { target: KUN, name: kunName, group: "kun" },
    ...AGENTS.filter((a) => !installed || installed.has(a.driver)).map((a) => ({ target: `agent:${a.driver}`, name: a.name, group: "agent" as const })),
    ...seats.filter((s) => SEAT_ID.test(s.id)).map((s) => ({ target: `seat:${s.id}`, name: s.name, group: "seat" as const })),
  ]
}

/** The name to show for a target; an unknown one falls back to Kun's. */
export function targetName(target: Target, rows: TargetRow[], kunName: string): string {
  return rows.find((r) => r.target === target)?.name ?? (target === KUN ? kunName : (AGENTS.find((a) => `agent:${a.driver}` === target)?.name ?? (target.startsWith("seat:") ? target.slice(5) : kunName)))
}

/** The targets that answered ready (Kun is always); null when nothing is known (no answer yet, or an older app). Never written to storage: the saved choice stays. */
let readyOnly: ReadonlySet<Target> | null = null

/** Tells which targets are ready; a change is announced like a new choice, so every picker and line reads again. */
export function setReadiness(next: ReadonlySet<Target> | null): void {
  const same = next === readyOnly || (!!next && !!readyOnly && next.size === readyOnly.size && [...next].every((t) => readyOnly!.has(t)))
  if (same) return
  readyOnly = next ? new Set(next) : null
  try {
    globalThis.dispatchEvent?.(new Event("kun:chat-target"))
  } catch {
    /* no window */
  }
}

/** The target the person saved, ready or not (a one-chat pick, `chatOverride`, is not saved and not counted here). */
export function readSavedTarget(): Target {
  try {
    return parseTarget(globalThis.localStorage?.getItem(TARGET_KEY))
  } catch {
    return KUN
  }
}

/** The target a message goes to: the saved one, or Kun while that one is known not to be ready. Kun outside a browser or when storage throws. */
export function readTarget(): Target {
  const saved = chatOverride?.target ?? readSavedTarget()
  return readyOnly && saved !== KUN && !readyOnly.has(saved) ? KUN : saved
}

export function writeTarget(target: Target): void {
  // A saved choice replaces the one-chat pick.
  chatOverride = null
  try {
    globalThis.localStorage?.setItem(TARGET_KEY, target)
    globalThis.dispatchEvent?.(new Event("kun:chat-target"))
  } catch {
    /* private mode: the choice lasts until the page closes */
  }
}

/** Other names a person calls an agent by, besides its row name. */
export const ALIASES: Record<string, string[]> = {
  "agent:claude": ["claude code", "claude"],
  "agent:codex": ["codex"],
  "agent:agy": ["antigravity", "agy", "gemini cli"],
  "agent:opencode": ["opencode"],
  "agent:hermes": ["hermes"],
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/**
 * A message that starts by handing the work to one agent or seat by name ("Ask Codex to investigate…", "have the
 * opencode agent review this", «اطلب من codex يراجع…») gives that row's target; anything else is null. Only the rows
 * passed count, so an agent that is not installed never matches. Kun is never a mention.
 */
export function mentionTarget(text: string, rows: TargetRow[]): Target | null {
  const s = text.trim().toLowerCase()
  if (!s) return null
  const names: { name: string; target: Target }[] = []
  for (const r of rows) {
    if (r.group === "kun") continue
    const list = [r.name.toLowerCase(), ...(ALIASES[r.target] ?? [])]
    if (r.group === "seat") list.push(r.target.slice(5))
    for (const n of list) if (n.trim()) names.push({ name: n.trim(), target: r.target })
  }
  // The longest name first ("gemini cli" before "gemini"); the stable sort keeps agents ahead of seats on a tie.
  names.sort((a, b) => b.name.length - a.name.length)
  for (const { name, target } of names) {
    const n = escapeRe(name)
    const en = new RegExp(`^(?:please\\s+)?(?:ask|have|let|tell|get)\\s+(?:the\\s+)?${n}(?:\\s+agent\\b|\\s*(?:\\bto\\b|[:,]))`)
    const ar = new RegExp(`^(?:اطلب\\s+من|خل[َّ]*ي|دع|اجعل)\\s+${n}(?=$|[\\s:,،])`)
    if (en.test(s) || ar.test(s)) return target
  }
  return null
}

// ---- the sticky model and effort of each target (`/model`, `/effort`) ----

/** One JSON map `{ [target]: { model, effort, label } }`, beside TARGET_KEY. */
export const PICK_KEY = "kun.chat.pick"

/** What the person fixed for one target. `label` is the model's short name, kept so the chip needs no lookup. */
export interface Pick {
  model: string | null
  effort: string | null
  label: string | null
}

/** A model or effort value the CLIs may be handed: no spaces, no flags, no shell. Fable is never one. */
const PICK_VALUE = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,99}$/
export const isFable = (s: string | null | undefined): boolean => /fable/i.test(s ?? "")
export const safePickValue = (s: string | null | undefined): string | null => {
  const v = (s ?? "").trim()
  return PICK_VALUE.test(v) && !isFable(v) ? v : null
}

const clean = (raw: unknown): Pick | null => {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  const model = typeof r.model === "string" ? safePickValue(r.model) : null
  const effort = typeof r.effort === "string" ? safePickValue(r.effort) : null
  const label = model && typeof r.label === "string" && !isFable(r.label) ? r.label.slice(0, 60) : null
  return model || effort ? { model, effort, label } : null
}

/** The stored map: unknown targets, bad values and Fable are dropped. */
export function parsePicks(raw: string | null | undefined): Record<Target, Pick> {
  const out: Record<Target, Pick> = {}
  try {
    const v = JSON.parse(raw ?? "{}") as Record<string, unknown>
    if (!v || typeof v !== "object") return out
    for (const [t, p] of Object.entries(v)) {
      if (parseTarget(t) !== t) continue
      const c = clean(p)
      if (c) out[t] = c
    }
  } catch {
    /* damaged: no picks */
  }
  return out
}

/** The map with `patch` merged into one target's pick; a null field clears it; an empty pick is removed. Pure. */
export function withPick(map: Record<Target, Pick>, target: Target, patch: Partial<Pick>): Record<Target, Pick> {
  const t = parseTarget(target)
  const cur = map[t] ?? { model: null, effort: null, label: null }
  const next = clean({ ...cur, ...patch, ...(patch.model === null ? { label: null } : {}) })
  const out = { ...map }
  if (next) out[t] = next
  else delete out[t]
  return out
}

/** A pick as Rust takes it: `driver` is the agent it was made for, and it is dropped when another one runs. */
export interface RunPick {
  driver: DriverKind
  model: string | null
  effort: string | null
}

/** What `ask` is handed for a target: null when nothing is fixed, and for a seat. Kun's picks are Claude's models. */
export function pickArg(target: Target, p: Pick | null | undefined): RunPick | null {
  if (!p || (!p.model && !p.effort)) return null
  const driver = target === KUN ? "claude" : askArgs(target).driver
  return driver && driver !== "web" ? { driver, model: p.model, effort: p.effort } : null
}

export function readPicks(): Record<Target, Pick> {
  try {
    return parsePicks(globalThis.localStorage?.getItem(PICK_KEY))
  } catch {
    return {}
  }
}

/** The saved pick of a target, whatever this chat has on top of it. */
export const readSavedPick = (target: Target): Pick | null => readPicks()[parseTarget(target)] ?? null

/** What one chat has fixed on top of the saved choice (`s` in the model picker): in memory only, so a restart and a new chat drop it. */
export interface ChatOverride {
  target: Target
  /** null: this chat uses the target's automatic model. */
  pick: Pick | null
}
let chatOverride: ChatOverride | null = null

export const readChatOverride = (): ChatOverride | null => chatOverride

const announce = () => {
  try {
    globalThis.dispatchEvent?.(new Event("kun:chat-target"))
  } catch {
    /* no window */
  }
}

/** Sends this chat's messages to `target`, with `patch` on top of the pick that target had (this chat's, else the saved one). Nothing is stored. */
export function setChatPick(target: Target, patch: Partial<Pick> = {}): void {
  const t = parseTarget(target)
  const base = chatOverride?.target === t ? chatOverride.pick : readSavedPick(t)
  const next = withPick({ [t]: base ?? { model: null, effort: null, label: null } }, t, patch)[t] ?? null
  chatOverride = { target: t, pick: next }
  note("choice", `model: ${[t, next?.model, next?.effort].filter(Boolean).join(" ")}`)
  announce()
}

/** The chat's own pick is dropped (a new chat). */
export function clearChatPick(): void {
  if (!chatOverride) return
  chatOverride = null
  announce()
}

/** The pick a run of `target` uses: this chat's own for the target it set, else the saved one. */
export const readPick = (target: Target): Pick | null => (chatOverride?.target === parseTarget(target) ? chatOverride.pick : readSavedPick(target))

/** Fixes (or, with null fields, clears) one target's model and effort; the same event as the target, so the picker follows. */
export function writePick(target: Target, patch: Partial<Pick>): void {
  // A saved pick replaces the one-chat pick.
  chatOverride = null
  try {
    globalThis.localStorage?.setItem(PICK_KEY, JSON.stringify(withPick(readPicks(), target, patch)))
    globalThis.dispatchEvent?.(new Event("kun:chat-target"))
  } catch {
    /* private mode: the choice lasts until the page closes */
  }
}

/** The target an explicit driver and seat name (the inverse of `askArgs`). Claude by name is Kun's own run only when no driver is given. */
export const targetOfRun = (driver: string | undefined, seat: string | undefined): Target => (driver === "web" && seat ? `seat:${seat}` : driver ? `agent:${driver}` : KUN)

/** Claude Code and Kun's own run are the same agent for a handoff: only a different lane counts as a change. */
export const laneOf = (target: Target): string => (target === KUN || target === "agent:claude" ? "claude" : target)
