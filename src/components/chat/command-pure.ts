// chat — the chat commands: the registry, parsing, argument completion, and the replies. Pure: no React, no IPC
// (node --test src/components/chat/command.test.ts). A command is recognised only when the message STARTS with it;
// any other "/word" is not a command and is sent exactly as before, so skills keep working.
// To add one (say `/image`): one entry in COMMANDS, its copy in command-config.ts, one `case` in content.tsx's runCommand.
import { command as C, fill } from "./command-config.ts"
import type { Copy } from "./config.ts"
import { slashContext, slashFilter, type SlashEntry } from "./keywords.ts"
import { logoOf } from "./logo-pure.ts"
import { familyOf, modelName } from "./model-pure.ts"
import { ALIASES, KUN, isFable, laneOf, safePickValue, type Pick, type Target, type TargetRow } from "./target-pure.ts"

export type CommandName = "model" | "effort" | "agent" | "ask" | "video" | "image" | "blender" | "filmcraft" | "status" | "new" | "help"

export interface CommandDef {
  name: CommandName
  /** `none`: complete as typed; `optional`: bare form shows the current choice; `required`: a bare form explains itself. */
  arg: "none" | "optional" | "required"
  /** The argument is free text that may run over several lines (a question, a brief); otherwise only the first line counts. */
  text: boolean
  /** Offered and recognised only where this tool is installed (a `tools` action id). */
  tool?: "blender" | "filmcraft" | "image"
  usage: string
  desc: Copy
}

export const COMMANDS: readonly CommandDef[] = [
  { name: "model", arg: "optional", text: false, usage: "/model [name|auto]", desc: C.descModel },
  { name: "effort", arg: "optional", text: false, usage: "/effort [level|auto]", desc: C.descEffort },
  { name: "agent", arg: "optional", text: false, usage: "/agent [name]", desc: C.descAgent },
  { name: "ask", arg: "required", text: true, usage: "/ask <target> <prompt>", desc: C.descAsk },
  { name: "video", arg: "none", text: false, usage: "/video", desc: C.descVideo },
  { name: "image", arg: "required", text: true, tool: "image", usage: "/image [gemini|chatgpt] [ratio] <description>", desc: C.descImage },
  { name: "blender", arg: "required", text: true, tool: "blender", usage: "/blender <brief>", desc: C.descBlender },
  { name: "filmcraft", arg: "required", text: true, tool: "filmcraft", usage: "/filmcraft <brief>", desc: C.descFilmcraft },
  { name: "status", arg: "none", text: false, usage: "/status", desc: C.descStatus },
  { name: "new", arg: "none", text: false, usage: "/new", desc: C.descNew },
  { name: "help", arg: "none", text: false, usage: "/help", desc: C.descHelp },
]

/** The commands that can be used here: a tool's command only when that tool is installed (null = not known yet: none). */
export const availableCommands = (tools: ReadonlySet<string> | null): CommandDef[] => COMMANDS.filter((c) => !c.tool || !!tools?.has(c.tool))

export interface ParsedCommand {
  name: CommandName
  /** The argument, trimmed. */
  arg: string
}

/**
 * The command a message starts with, or null (an unknown word, a tool that is not installed, a slash mid-sentence). A command
 * that takes no argument but has text after it is not one either: "/video make a reel" is the skill, and no words are lost.
 */
export function parseCommand(text: string, tools: ReadonlySet<string> | null): ParsedCommand | null {
  const m = /^\s*\/([A-Za-z][A-Za-z-]*)(?=\s|$)([\s\S]*)$/.exec(text)
  if (!m) return null
  const def = availableCommands(tools).find((c) => c.name === m[1]!.toLowerCase())
  if (!def) return null
  const rest = m[2]!
  if (def.arg === "none" && rest.trim()) return null
  return { name: def.name, arg: (def.text ? rest : (rest.split("\n")[0] ?? "")).trim() }
}

/** The platform check `/image` needs (the seats' picture pipeline is Mac-only): true for a macOS webview's user agent. */
export const isMacUA = (ua: string | null | undefined): boolean => /\bMacintosh\b|\bMac OS X\b/.test(ua ?? "") && !/iPhone|iPad/.test(ua ?? "")

export const IMAGE_RATIOS = ["1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "21:9"] as const
/** The picture seats, the default first. */
export const IMAGE_SEATS = ["chatgpt", "gemini"] as const

/** `/image [gemini|chatgpt] [ratio] <description>`: a seat and a ratio count only as the leading words, the rest is the description. */
export function parseImage(arg: string): { seat: string | null; ratio: string | null; prompt: string } {
  let rest = arg.trim()
  let seat: string | null = null
  let ratio: string | null = null
  for (let i = 0; i < 2; i++) {
    const m = /^(\S+)(?:\s+([\s\S]*))?$/.exec(rest)
    if (!m) break
    const w = m[1]!.toLowerCase()
    if (!seat && (IMAGE_SEATS as readonly string[]).includes(w)) seat = w
    else if (!ratio && (IMAGE_RATIOS as readonly string[]).includes(w)) ratio = w
    else break
    rest = (m[2] ?? "").trim()
  }
  return { seat, ratio, prompt: rest }
}

/** Wraps text so Arabic around it cannot flip it (model ids, names, usage lines): a left-to-right isolate. */
export const isolate = (s: string): string => `⁦${s}⁩`

const t = (isAr: boolean) => (c: Copy) => (isAr ? c.ar : c.en)

// ---- lanes and choices ----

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

const key = (s: string) => s.toLowerCase().replace(/[\s._\-:/]+/g, "")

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

const AUTO = /^(auto|default|تلقائي)$/i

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

const rowWords = (r: TargetRow): string[] => [...new Set([r.name.toLowerCase(), r.target === KUN ? "kun" : r.target.slice(r.target.indexOf(":") + 1), ...(ALIASES[r.target] ?? [])])]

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

// ---- the menu ----

/** The argument being typed: `/model op` gives `{ command: "model", start: 7, fragment: "op" }`. Null for the command word itself. */
export function commandContext(text: string, caret: number, tools: ReadonlySet<string> | null): { command: CommandName; start: number; fragment: string } | null {
  const before = text.slice(0, caret)
  const m = /^(\s*\/([A-Za-z][A-Za-z-]*)[ \t]+)([^\n]*)$/.exec(before)
  if (!m) return null
  const def = availableCommands(tools).find((c) => c.name === m[2]!.toLowerCase())
  if (!def || def.arg === "none") return null
  const fragment = m[3]!
  // /ask completes its target only: once a space follows the target, the question is free text.
  if (def.name === "ask" && /\s/.test(fragment)) return null
  return { command: def.name, start: m[1]!.length, fragment }
}

/** The menu's command rows (only those usable here). `model` is the current pick's label (null: automatic): `/model` says so on its row. */
export function commandEntries(isAr: boolean, tools: ReadonlySet<string> | null, model?: string | null): SlashEntry[] {
  return availableCommands(tools).map((c) => ({
    kind: "command",
    id: c.name,
    name: c.name,
    title: `/${c.name}`,
    hint: c.name === "model" && model !== undefined ? fill(t(isAr)(C.descModelNow), { model: model ? isolate(model) : t(isAr)(C.auto) }) : t(isAr)(c.desc),
    keywords: [c.usage, c.desc.en, c.desc.ar],
    group: -1,
    command: c.name,
    complete: c.arg === "none",
  }))
}

/** The width, in characters, of the name column the menu's command, skill and argument rows share (their descriptions line up). */
export function nameColumn(entries: readonly SlashEntry[]): number {
  let longest = 0
  for (const e of entries) {
    if (e.kind !== "command" && e.kind !== "skill" && e.kind !== "argument") continue
    longest = Math.max(longest, (e.kind === "argument" ? e.title : `/${e.name}`).length)
  }
  return Math.min(24, Math.max(8, longest + 1))
}

/** True for a skill that a command of the same name hides. */
export const hiddenByCommand = (skillName: string, tools: ReadonlySet<string> | null): boolean => availableCommands(tools).some((c) => c.name === skillName.toLowerCase())

/** What the box's text offers right now: the rows, which kind of menu, where its fragment starts. */
export interface Menu {
  kind: "word" | "argument" | "mention"
  /** The text offset the fragment starts at (a "/" for the word, the first character of an argument). */
  start: number
  fragment: string
  /** Changes whenever the rows could: the composer resets its highlight and its Escape on it. */
  key: string
  items: SlashEntry[]
  /** The word typed so far is exactly a command: Enter sends it (a bare `/model` shows the current choice) while Tab still picks. */
  exact: boolean
}

/**
 * The slash menu for the text and caret: a command's arguments when one is being typed, else the word after "/"
 * filtered over the formulas and skills. Commands are offered only for a word at the start of the message.
 */
export function slashMenu(
  text: string,
  caret: number,
  entries: readonly SlashEntry[] | undefined,
  tools: ReadonlySet<string> | null,
  args: ((command: CommandName, fragment: string) => SlashEntry[]) | undefined,
): Menu | null {
  const a = commandContext(text, caret, tools)
  if (a) return { kind: "argument", start: a.start, fragment: a.fragment, key: `arg:${a.command}:${a.start}:${a.fragment}`, items: args?.(a.command, a.fragment) ?? [], exact: false }
  const s = slashContext(text, caret)
  if (!s || !entries) return null
  const atStart = text.slice(0, s.start).trim() === ""
  const items = slashFilter(s.fragment, atStart ? [...entries] : entries.filter((e) => e.kind !== "command"))
  const first = items[0]
  return { kind: "word", start: s.start, fragment: s.fragment, key: `${s.start}:${s.fragment}`, items, exact: first?.kind === "command" && first.name === s.fragment.toLowerCase() }
}

const fits = (fragment: string, ...fields: (string | null)[]): boolean => {
  const q = key(fragment)
  return !q || fields.some((f) => !!f && (key(f).startsWith(q) || key(f).includes(q)))
}

export interface ArgEnv {
  isAr: boolean
  lanes: readonly Lane[]
  rows: readonly TargetRow[]
  current: Target
}

const argRow = (command: CommandName, value: string, title: string, hint: string, complete: boolean, logo?: string | null): SlashEntry => ({
  kind: "argument",
  id: `${command}:${value}`,
  name: value,
  title,
  hint,
  keywords: [],
  group: 3,
  command,
  value,
  complete,
  logo,
})

/** The rows for the argument typed so far. Empty when there is nothing to offer (the menu then closes). */
export function completeArgs(command: CommandName, fragment: string, env: ArgEnv): SlashEntry[] {
  const tr = t(env.isAr)
  switch (command) {
    case "model": {
      const out: SlashEntry[] = []
      if (!fragment.trim() || AUTO.test(fragment.trim()) || "auto".startsWith(fragment.trim().toLowerCase()))
        out.push(argRow("model", "auto", tr(C.autoModel), tr(C.autoHint), true))
      for (const c of buildChoices(env.lanes)) {
        if (!fits(fragment, c.model, c.label, c.handle, c.lane)) continue
        out.push(argRow("model", c.handle, c.label, c.keep ? (c.lane === c.label && c.target.startsWith("seat:") ? tr(C.seatHint) : tr(C.laneHint)) : c.lane, true, logoOf(c.target, c.model)))
      }
      return out
    }
    case "effort": {
      const lane = env.lanes.find((l) => l.target === env.current)
      const out: SlashEntry[] = []
      if (!lane?.efforts.length) return out
      if (fits(fragment, "auto")) out.push(argRow("effort", "auto", tr(C.autoModel), tr(C.autoHint), true))
      for (const e of lane.efforts) if (fits(fragment, e)) out.push(argRow("effort", e, e, lane.name, true))
      return out
    }
    case "agent":
    case "ask":
      return env.rows
        .filter((r) => fits(fragment, ...rowWords(r)))
        .map((r) => argRow(command, r.target === KUN ? "kun" : r.target.slice(r.target.indexOf(":") + 1), r.name, r.group === "seat" ? tr(C.seatHint) : "", command === "agent", logoOf(r.target)))
    default:
      return []
  }
}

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
    `- ${tr(C.statusNow)}: ${fill(tr(C.nowOn), { name: isolate(lane?.name ?? env.current), model: modelShown(env.isAr, env.pick), effort: effortShown(env.isAr, env.pick) })}`,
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
