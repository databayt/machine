// chat — the one context vector the home reads: department, repo, sub, block, issue, target, model, effort, gear, health, language
// and the terms detected in the box. The board, the pool, the chips, the voice hotwords and the trace all take their key from it.
// Pure: no React, no IPC (node --test src/components/chat/context-vector.test.ts).

/** Who runs the turn: the kun engine's own chat, a code-agent driver, or a web chat seat. */
export interface ChatTarget {
  kind: "kun" | "driver" | "seat"
  id: string
}

export interface ChatCtx {
  dept: string
  repo: string
  sub: string
  block: string
  /** `databayt/<repo>#<n>` or "" / null for none. */
  issue: string | null
  target: ChatTarget
  model: string
  effort: string
  /** The gear menu's picks, key to value. */
  gearPicks: Record<string, string>
  /** The machine's health: `green`, `red`, ... */
  health: string
  lang: "en" | "ar"
  /** Terms detected in the box (repo, block, skill, sub names), as the person wrote them. */
  typed: string[]
}

export const EMPTY_CTX: ChatCtx = {
  dept: "",
  repo: "",
  sub: "",
  block: "",
  issue: null,
  target: { kind: "kun", id: "kun" },
  model: "",
  effort: "",
  gearPicks: {},
  health: "",
  lang: "en",
  typed: [],
}

/** A context with every part present. */
export function makeCtx(p: Partial<ChatCtx> = {}): ChatCtx {
  return { ...EMPTY_CTX, ...p, target: { ...EMPTY_CTX.target, ...(p.target ?? {}) }, gearPicks: { ...(p.gearPicks ?? {}) }, typed: [...(p.typed ?? [])] }
}

const SEP = "␟" // a unit separator no real value contains

/** One key for the whole vector: any change that may change the home re-keys it. */
export function ctxKey(c: ChatCtx): string {
  const gear = Object.keys(c.gearPicks)
    .sort()
    .map((k) => `${k}=${c.gearPicks[k]}`)
    .join(",")
  const typed = [...new Set(c.typed.map((t) => t.toLowerCase()))].sort().join(",")
  return [c.dept, c.repo, c.sub, c.block, c.issue ?? "", c.target.kind, c.target.id, c.model, c.effort, gear, c.health, c.lang, typed].join(SEP)
}

/** What needs a station refetch: only department and repo. Everything else re-ranks locally. */
export function fetchKey(c: Pick<ChatCtx, "dept" | "repo">): string {
  return `${c.dept}|${c.repo}`
}
