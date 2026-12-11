// chat — the slash menu: the commands offered for the text and caret, and the arguments completed for one being typed.
// Pure: no React, no IPC (node --test src/components/chat/command.test.ts).
import { command as C, fill } from "./command-config.ts"
import { type CommandName, availableCommands, isolate, t } from "./command-parse.ts"
import { AUTO, type Lane, buildChoices, key, rowWords } from "./command-match.ts"
import { slashContext, slashFilter, type SlashEntry } from "./keywords.ts"
import { logoOf } from "./logo-pure.ts"
import { KUN, type Target, type TargetRow } from "./target-pure.ts"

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
  kind: "word" | "argument" | "mention" | "dollar" | "issue"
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
