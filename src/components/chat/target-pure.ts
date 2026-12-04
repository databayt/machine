// chat — where a home-chat message goes: Kun (the default), a code agent, or a chat-model seat.
// Pure: no React, no IPC (node --test src/components/chat/target.test.ts).
import type { DriverKind } from "../driver/types.ts"

/** `kun` · `agent:<driver>` · `seat:<id>`. One string, so it persists as it is. */
export type Target = string

export const KUN: Target = "kun"
export const TARGET_KEY = "kun.chat.target"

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

/** The stored target; Kun outside a browser or when storage throws. */
export function readTarget(): Target {
  try {
    return parseTarget(globalThis.localStorage?.getItem(TARGET_KEY))
  } catch {
    return KUN
  }
}

export function writeTarget(target: Target): void {
  try {
    globalThis.localStorage?.setItem(TARGET_KEY, target)
    globalThis.dispatchEvent?.(new Event("kun:chat-target"))
  } catch {
    /* private mode: the choice lasts until the page closes */
  }
}

/** Other names a person calls an agent by, besides its row name. */
const ALIASES: Record<string, string[]> = {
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
