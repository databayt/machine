// chat — what the chat answers to a command: the replies of "/model", "/effort", "/agent", "/help" and "/status", in Arabic or
// English. It states only what the actions returned. Pure: no React, no IPC (node --test src/components/chat/command.test.ts).
import { command as C, fill } from "./command-config.ts"
import { type CommandDef, availableCommands, isolate, t } from "./command-parse.ts"
import type { AgentMatch, Choice, EffortMatch, Lane, ModelMatch, RunStateLike } from "./command-match.ts"
import { landing } from "./command-match.ts"
import type { ArgEnv } from "./command-menu.ts"
import { laneOf, type Pick, type Target, type TargetRow } from "./target-pure.ts"

// ---- replies ----

export interface ReplyEnv extends ArgEnv {
  pick: Pick | null
  run: RunStateLike | null
}

const laneName = (env: ArgEnv, target: Target) => env.lanes.find((l) => l.target === target)?.name ?? env.rows.find((r) => r.target === target)?.name ?? target
const modelShown = (isAr: boolean, p: Pick | null) => (p?.model ? isolate(p.label || p.model) : t(isAr)(C.auto))
const effortShown = (isAr: boolean, p: Pick | null) => (p?.effort ? isolate(p.effort) : t(isAr)(C.auto))

/** Why a pick may not take effect now (the profile locks the agent, or a free route runs the messages); empty when it applies. */
export function whyNotApplied(env: ReplyEnv, target: Target): string[] {
  const tr = t(env.isAr)
  if (target.startsWith("seat:") || !env.run) return []
  const out: string[] = []
  if (env.run.driver_locked) out.push(tr(C.lockedDriver))
  else if (env.run.free_route) out.push(fill(tr(C.freeRoute), { route: isolate(env.run.free_route) }))
  return out
}

const pinNote = (env: ReplyEnv, target: Target, p: Pick | null): string[] =>
  env.run?.pinned_model && p?.model && laneOf(target) === "claude" ? [fill(t(env.isAr)(C.pinned), { model: isolate(env.run.pinned_model) })] : []

const MAX_LISTED = 12

const lanesList = (env: ArgEnv): string[] => {
  const tr = t(env.isAr)
  return env.lanes
    .filter((l) => l.target !== "agent:claude")
    .map((l) => {
      if (l.group === "seat") return `- ${isolate(l.name)}`
      const models = l.models
      let body: string
      if (models === null) body = tr(C.notLoaded)
      else if (!models.length) body = l.freeText ? tr(C.typedModel) : tr(C.notLoaded)
      else {
        const shown = models.slice(0, MAX_LISTED).map((m) => isolate(m.id === m.name ? m.id : `${m.name} (${m.id})`))
        body = shown.join(", ") + (models.length > MAX_LISTED ? `, ${fill(tr(C.moreModels), { n: models.length - MAX_LISTED })}` : "") + (l.freeText ? `, ${tr(C.typedModel)}` : "")
      }
      return `- **${l.name}**: ${body}`
    })
}

/** `/model` with no argument: where things stand, then every pick. */
export function modelOverview(env: ReplyEnv): string {
  const tr = t(env.isAr)
  const lines = [
    fill(tr(C.nowOn), { name: isolate(laneName(env, env.current)), model: modelShown(env.isAr, env.pick), effort: effortShown(env.isAr, env.pick) }),
    ...whyNotApplied(env, env.current),
    ...pinNote(env, env.current, env.pick),
    "",
    `**${tr(C.modelsHead)}**`,
    ...lanesList(env),
  ]
  return lines.join("\n")
}

/** The list of candidates under a message that changed nothing. */
const candidates = (env: ArgEnv, list: readonly Choice[]): string => list.map((c) => `- ${isolate(c.model ? `${c.lane} ${c.model}` : c.label)}`).join("\n")

export const reply = {
  /**
   * After `/model <arg>` and after the picker. `chat` says it was set for this chat only; `effort` is the effort changed with it
   * (null: back to automatic), left out when it was not touched. One short line, then why it may not apply.
   */
  model(env: ReplyEnv, arg: string, m: ModelMatch, opts: { chat?: boolean; effort?: string | null } = {}): string {
    const tr = t(env.isAr)
    const chat = !!opts.chat
    const tail = opts.effort === undefined ? "" : ` · ${fill(tr(C.effortIs), { effort: opts.effort ? isolate(opts.effort) : tr(C.auto) })}`
    /** The model's name, with its lane when that is not Kun's own Claude. */
    const shown = (label: string, target: Target) =>
      laneOf(target) === "claude" ? isolate(label) : fill(tr(C.onLane), { model: isolate(label), name: isolate(laneName(env, target)) })
    switch (m.kind) {
      case "empty":
        return modelOverview(env)
      case "fable":
        return tr(C.fable)
      case "bad":
        return tr(C.badName)
      case "ambiguous":
        return `${fill(tr(C.ambiguous), { q: arg })}\n${candidates(env, m.choices)}`
      case "unknown":
        return `${fill(tr(C.unknown), { q: arg })}\n${lanesList(env).join("\n")}`
      case "auto": {
        const target = m.lane?.target ?? env.current
        return [fill(tr(chat ? C.clearedModelChat : C.clearedModel), { name: isolate(laneName(env, target)) }) + tail, ...whyNotApplied(env, target)].join("\n")
      }
      case "free": {
        const p: Pick = { model: m.model, effort: env.pick?.effort ?? null, label: m.model }
        return [fill(tr(chat ? C.setModelChat : C.setModel), { model: shown(m.model, m.lane.target) }) + tail, ...whyNotApplied(env, m.lane.target), ...pinNote(env, m.lane.target, p)].join("\n")
      }
      case "pick": {
        const target = landing(m.choice, env.current)
        const name = isolate(laneName(env, target))
        const p: Pick | null = m.choice.model ? { model: m.choice.model, effort: null, label: m.choice.label } : null
        const head = m.choice.keep ? fill(tr(chat ? C.setLaneChat : C.setLane), { name }) : fill(tr(chat ? C.setModelChat : C.setModel), { model: shown(m.choice.label, target) })
        return [head + tail, ...whyNotApplied(env, target), ...pinNote(env, target, p)].join("\n")
      }
    }
  },
  effort(env: ReplyEnv, arg: string, m: EffortMatch): string {
    const tr = t(env.isAr)
    const name = isolate(laneName(env, env.current))
    const lane = env.lanes.find((l) => l.target === env.current)
    switch (m.kind) {
      case "none":
        return fill(tr(C.effortNone), { name })
      case "empty":
        return [fill(tr(C.nowOn), { name, model: modelShown(env.isAr, env.pick), effort: effortShown(env.isAr, env.pick) }), ...whyNotApplied(env, env.current), "", `**${tr(C.effortHead)}**`, ...(lane?.efforts ?? []).map((e) => `- ${isolate(e)}`)].join("\n")
      case "auto":
        return [fill(tr(C.clearedEffort), { name }), ...whyNotApplied(env, env.current)].join("\n")
      case "pick":
        return [fill(tr(C.setEffort), { name, effort: isolate(m.effort) }), ...whyNotApplied(env, env.current)].join("\n")
      case "ambiguous":
        return `${fill(tr(C.ambiguous), { q: arg })}\n${m.choices.map((e) => `- ${isolate(e)}`).join("\n")}`
      case "unknown":
        return `${fill(tr(C.unknownEffort), { q: arg })}\n${(lane?.efforts ?? []).map((e) => `- ${isolate(e)}`).join("\n")}`
    }
  },
  /** After `/agent <arg>` (and the bare form, which lists who runs your messages). */
  agent(env: ReplyEnv, arg: string, m: AgentMatch | null): string {
    const tr = t(env.isAr)
    const list = env.rows.map((r) => `- ${isolate(r.name)}${r.target === env.current ? " ✓" : ""}`)
    if (!m) return [`**${tr(C.agentHead)}**`, ...list, ...whyNotApplied(env, env.current)].join("\n")
    if (m.kind === "pick") return [fill(tr(C.agentSet), { name: isolate(m.row.name) }), ...whyNotApplied(env, m.row.target)].join("\n")
    if (m.kind === "ambiguous") return `${fill(tr(C.ambiguous), { q: arg })}\n${m.rows.map((r) => `- ${isolate(r.name)}`).join("\n")}`
    return `${fill(tr(C.agentUnknown), { q: arg })}\n${list.join("\n")}`
  },
  help(isAr: boolean, tools: ReadonlySet<string> | null): string {
    const tr = t(isAr)
    return [tr(C.helpHead), "", ...availableCommands(tools).map((c) => `- ${isolate(c.usage)}: ${tr(c.desc)}`)].join("\n")
  },
  usage(isAr: boolean, def: CommandDef): string {
    return fill(t(isAr)(C.usage), { usage: isolate(def.usage) })
  },
}

export interface StatusEnv {
  isAr: boolean
  current: Target
  pick: Pick | null
  rows: readonly TargetRow[] | null
  /** Agent kinds installed; null when the read failed. */
  installed: ReadonlySet<string> | null
  /** Seats listed on this computer; null when the read failed. */
  seats: readonly { id: string; name: string }[] | null
  /** Tool ids installed with their labels; null when the read failed. */
  tools: readonly { id: string; label: string; installed: boolean }[] | null
  run: RunStateLike | null
  lanes: readonly Lane[]
  /** `doorStatus()`: undefined/null = not read (outside the app, or the read failed). */
  door?: { open: boolean; waiting: number; working: number } | null
  /** The targets that are not ready, one line each (reason and what to do); empty or missing: none. */
  notReady?: readonly string[]
}

/** `/status`: one compact list. It states only what the actions returned; where a read failed it says so. */
export function statusReply(env: StatusEnv): string {
  const tr = t(env.isAr)
  const yes = tr(C.installed)
  const no = tr(C.missing)
  const failed = tr(C.readFailed)
  const lane = env.lanes.find((l) => l.target === env.current)
  const agents = env.installed ? ["claude", "codex", "agy", "opencode", "hermes"].map((k) => `${isolate(k)}: ${env.installed!.has(k) ? yes : no}`).join(", ") : failed
  const seats = env.seats ? (env.seats.length ? env.seats.map((s) => isolate(s.name)).join(", ") : tr(C.noSeats)) : failed
  const tools = env.tools ? env.tools.filter((x) => x.installed).map((x) => isolate(x.label)).join(", ") || no : failed
  const lines = [
    `**${tr(C.statusHead)}**`,
    `- ${fill(tr(C.nowOn), { name: isolate(lane?.name ?? env.current), model: modelShown(env.isAr, env.pick), effort: effortShown(env.isAr, env.pick) })}`,
    `- ${tr(C.statusAgents)}: ${agents}`,
    `- ${tr(C.statusSeats)}: ${seats}`,
    `- ${tr(C.statusTools)}: ${tools}`,
  ]
  lines.push(
    `- ${tr(C.statusDoor)}: ${env.door ? (env.door.open ? fill(tr(C.doorOpen), { waiting: env.door.waiting, working: env.door.working }) : tr(C.doorClosed)) : failed}`,
  )
  if (env.notReady?.length) lines.push(`- ${tr(C.statusNotReady)}:`, ...env.notReady.map((l) => `  - ${l}`))
  if (env.run?.driver_locked) lines.push(`- ${tr(C.statusLocked)}`)
  else if (env.run?.free_route) lines.push(`- ${fill(tr(C.statusFree), { route: isolate(env.run.free_route) })}`)
  if (env.run?.pinned_model) lines.push(`- ${fill(tr(C.statusPinned), { model: isolate(env.run.pinned_model) })}`)
  return lines.join("\n")
}
