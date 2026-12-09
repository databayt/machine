// signin — the pure half of the sign-in table. A VIEW over what the app already knows: the readiness state (a step
// per fact) and the web seats list. It never probes anything and never guesses: a fact with no step on this
// computer is "none" (a dash). (No React, no IPC, so node can test it.)
import type { BrainView, ProvidersView } from "../model/types.ts"
import type { StepStatus, StepView } from "../setup/types.ts"
import type { SeatInfo, SeatStatus } from "../brainstorm/types.ts"

export type AgentId = "claude" | "codex" | "opencode" | "hermes" | "antigravity" | "free"
export type Fact = "installed" | "signedIn" | "compiled"

export const FACTS: readonly Fact[] = ["installed", "signedIn", "compiled"]

/**
 * Which readiness step answers which fact, by the catalog's own ids (kun's `.claude/machine/readiness.json`).
 * The `win.` twin of a step comes second: only one of the two exists on a given computer. An empty list is a fact
 * kun has no step for at all (a dash). The free lane is Free Claude Code, and its "signed in" is the free models'
 * keys being connected.
 */
export const AGENT_STEPS: Record<AgentId, Record<Fact, string[]>> = {
  claude: {
    installed: ["claude.cli", "win.claude.cli"],
    signedIn: ["anthropic.login", "win.anthropic.login"],
    compiled: ["compile.claude", "win.compile.claude"],
  },
  codex: {
    installed: ["codex.cli", "win.codex.cli"],
    signedIn: ["codex.login"],
    compiled: ["compile.codex", "win.compile.codex"],
  },
  opencode: {
    installed: ["opencode.cli", "win.opencode.cli"],
    signedIn: ["opencode.login"],
    compiled: ["compile.opencode", "win.compile.opencode"],
  },
  hermes: {
    installed: ["hermes.cli", "win.hermes.cli"],
    signedIn: ["hermes.login"],
    compiled: ["compile.hermes", "win.compile.hermes"],
  },
  antigravity: {
    installed: ["agy.cli"],
    signedIn: ["agy.eligible"],
    compiled: ["compile.agy", "win.compile.agy"],
  },
  free: {
    installed: ["fcc.cli"],
    signedIn: ["pool.keys"],
    compiled: [],
  },
}

export const AGENT_ORDER: readonly AgentId[] = ["claude", "codex", "opencode", "hermes", "antigravity", "free"]

export type CellKind = "ready" | "notReady" | "unknown" | "none"

export interface Cell {
  kind: CellKind
  /** The step this cell was read from, so a row that is not ready can link to it. */
  stepId?: string
  stage?: string
}

type StepLite = Pick<StepView, "id" | "stage" | "status">

const READY: StepStatus[] = ["pass", "fixed", "updated", "update-available"]
const NOT_READY: StepStatus[] = ["fail", "blocked", "human"]
// The step is not applicable here, or the person removed it on purpose: not a fact on this computer.
const ABSENT: StepStatus[] = ["skip", "removed", "removing"]

/** One fact from the first of its step ids that this computer has and has not set aside. */
export function cellFor(steps: readonly StepLite[], removed: readonly string[], ids: readonly string[]): Cell {
  for (const id of ids) {
    const s = steps.find((x) => x.id === id)
    if (!s || removed.includes(id) || ABSENT.includes(s.status)) continue
    const at = { stepId: s.id, stage: s.stage }
    if (READY.includes(s.status)) return { kind: "ready", ...at }
    if (NOT_READY.includes(s.status)) return { kind: "notReady", ...at }
    // pending, unknown, fixing: the step exists but has not said yet.
    return { kind: "unknown", ...at }
  }
  return { kind: "none" }
}

export interface AgentRow {
  id: AgentId
  cells: Record<Fact, Cell>
  /** The first fact that is not ready, with its step: where Setup picks up. */
  fix: { stepId: string; stage: string } | null
}

/** One row per code agent. */
export function agentRows(steps: readonly StepLite[], removed: readonly string[]): AgentRow[] {
  return AGENT_ORDER.map((id) => {
    const cells = Object.fromEntries(FACTS.map((f) => [f, cellFor(steps, removed, AGENT_STEPS[id][f])])) as Record<Fact, Cell>
    const bad = FACTS.map((f) => cells[f]).find((c) => c.kind === "notReady" && c.stepId && c.stage)
    return { id, cells, fix: bad?.stepId && bad.stage ? { stepId: bad.stepId, stage: bad.stage } : null }
  })
}

/** `/<lang>/setup/?stage=…&step=…`: where a row that is not ready sends the person. Nothing is run from the table. */
export function setupHref(lang: string, fix: { stepId: string; stage: string }): string {
  return `/${lang}/setup/?stage=${encodeURIComponent(fix.stage)}&step=${encodeURIComponent(fix.stepId)}`
}

/** The readiness state's own timestamp: ISO text, or a number in seconds or milliseconds. None when it says none. */
export function checkedAt(at: string | number | null | undefined): Date | null {
  if (at === null || at === undefined || at === "") return null
  const ms = typeof at === "number" ? (at < 1e11 ? at * 1000 : at) : Date.parse(at)
  const d = new Date(ms)
  return Number.isNaN(d.getTime()) ? null : d
}

export type SeatKind = "ready" | "notReady" | "unknown" | "closed"

export interface SeatCell {
  kind: SeatKind
  /** The site says the free quota is used up. */
  limit: boolean
}

/** One seat's answer to "Check": what its adapter says, or why it could not say. Never a guess. */
export function seatCell(result: { status: SeatStatus } | { error: string }): SeatCell {
  if ("error" in result) return { kind: /not open/i.test(result.error) ? "closed" : "unknown", limit: false }
  const s = result.status
  if (!s.adapter) return { kind: "unknown", limit: false }
  if (s.needsLogin) return { kind: "notReady", limit: false }
  if (s.ready) return { kind: "ready", limit: !!s.limit }
  return { kind: "unknown", limit: !!s.limit }
}

/** A seat is "installed" when kun ships its adapter; a seat has no native config to compile. */
export function seatInstalled(seat: Pick<SeatInfo, "adapter">): CellKind {
  return seat.adapter ? "ready" : "notReady"
}

export type LadderStep = "claude" | "pool" | "nous" | "seat"

export const LADDER: readonly LadderStep[] = ["claude", "pool", "nous", "seat"]

/**
 * The order a run moves through when Claude is not available, each step ready or not from what the Model page
 * already loads (the brain routes, the providers, the seats). Unknown is not ready. This is a reading, not a control.
 */
export function ladderReady(input: {
  brain: BrainView | null | undefined
  providers: Pick<ProvidersView, "pool_ready" | "rows"> | null | undefined
  seats: readonly Pick<SeatInfo, "adapter">[] | null | undefined
}): Record<LadderStep, boolean> {
  const route = (id: string) => input.brain?.routes.find((r) => r.route === id)
  const claude = route("claude")
  const omni = route("omniroute")
  const nous = input.providers?.rows.find((r) => r.id === "nous")
  return {
    claude: !!claude?.installed,
    // The pool's own word when the providers are known; else the route card's own "ready" (installed and keyed).
    pool: input.providers ? input.providers.pool_ready : !!omni?.installed && !!omni.key_set,
    nous: !!nous && nous.enabled && nous.status === "connected",
    seat: (input.seats ?? []).some((s) => s.adapter),
  }
}
