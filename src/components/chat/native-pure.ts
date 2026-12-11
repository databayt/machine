// chat — Claude Code's own commands (`/goal`, `/compact`, `/clear`): offered in the "/" menu on the Claude lane only and sent as
// typed. They are menu rows, not entries of COMMANDS: nothing in Machine runs them, `parseCommand` leaves them alone and the
// message goes to Claude Code as it is. Pure (node --test src/components/chat/trigger.test.ts).
import type { Copy } from "./config.ts"
import { trigger as X } from "./trigger-config.ts"
import { KUN, laneOf, type Target } from "./target-pure.ts"
import type { SlashEntry } from "./keywords.ts"

export interface NativeDef {
  name: "goal" | "compact" | "clear"
  /** Picking the row sends it now (it needs nothing more); otherwise it is written and the person adds the rest. */
  complete: boolean
  usage: string
  desc: Copy
}

export const NATIVE: readonly NativeDef[] = [
  { name: "goal", complete: false, usage: "/goal <condition>", desc: X.descGoal },
  { name: "compact", complete: true, usage: "/compact [instructions]", desc: X.descCompact },
  { name: "clear", complete: true, usage: "/clear", desc: X.descClear },
]

/** Kun's own Claude models and Claude Code are the Claude lane; any other agent or seat has none of these commands. */
export const onClaudeLane = (target: Target | null | undefined): boolean => laneOf(target ?? KUN) === "claude"

/** The menu rows for the commands Claude Code owns; none off the Claude lane. They share the commands' group, so they sit with them. */
export function nativeEntries(isAr: boolean, target: Target | null | undefined): SlashEntry[] {
  if (!onClaudeLane(target)) return []
  return NATIVE.map((c) => ({
    kind: "command",
    id: `native:${c.name}`,
    name: c.name,
    title: `/${c.name}`,
    hint: isAr ? c.desc.ar : c.desc.en,
    keywords: [c.usage, c.desc.en, c.desc.ar],
    group: -1,
    command: c.name,
    complete: c.complete,
  }))
}
