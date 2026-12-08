// chat — the model picker a bare `/model` opens: its rows, their order and numbers, the highlight, the effort line and what a key does.
// Pure: no React, no IPC (node --test src/components/chat/model-picker.test.ts). The component stays thin.
import { command as C, fill } from "./command-config.ts"
import { buildChoices, isolate, landing, type Choice, type Lane, type ModelMatch } from "./command-pure.ts"
import type { Copy } from "./config.ts"
import { logoOf } from "./logo-pure.ts"
import { familyOf, type Family } from "./model-pure.ts"
import { KUN, isFable, laneOf, type Pick as ModelPick, type Target } from "./target-pure.ts"

export interface PickerRow {
  /** Stable across reads: the highlight follows it, never an index. */
  key: string
  kind: "default" | "model" | "lane" | "more"
  /** 1.. for a row a digit picks; null for "More models". */
  number: number | null
  label: string
  /** One muted line; "" when there is nothing to say (an unknown model). */
  desc: string
  /** Where a pick of this row lands (a Claude model keeps Claude Code when that is the target). */
  target: Target
  model: string | null
  logo: string | null
  /** The pick now in force. */
  current: boolean
  /** The `/model` choice behind it; null for Default and "More models". */
  choice: Choice | null
}

export interface PickerEnv {
  isAr: boolean
  /** The lanes that are ready (`snap.lanes`): nothing else is ever listed. */
  lanes: readonly Lane[]
  current: Target
  pick: ModelPick | null
  /** "More models" is open. */
  expanded: boolean
  /** A private chat goes to Kun and Claude only: no other agent is listed. */
  privateChat: boolean
}

const t = (isAr: boolean) => (c: Copy) => (isAr ? c.ar : c.en)

const FAMILY_DESC: Record<Family, Copy> = { opus: C.famOpus, sonnet: C.famSonnet, haiku: C.famHaiku }

/** The lanes with a row of their own: Kun's Claude models are the Claude Code ones too, so Claude Code has none. */
const otherLanes = (lanes: readonly Lane[]) => lanes.filter((l) => l.target !== KUN && l.target !== "agent:claude")

/** The model a pick holds is this id (or the same Claude family: ids differ between reads). */
const samePick = (pick: ModelPick | null, id: string): boolean => !!pick?.model && (pick.model === id || (!!familyOf(id) && familyOf(pick.model) === familyOf(id)))

/** The models of the other lanes that "More models" opens. Never Fable. */
export const extraChoices = (lanes: readonly Lane[], privateChat: boolean): Choice[] =>
  privateChat ? [] : buildChoices(lanes).filter((c) => !c.keep && c.target !== KUN && c.target !== "agent:claude" && !!c.model && !isFable(c.model) && !isFable(c.label))

/** Whether the pick now in force is one of the models behind "More models" (the picker then opens expanded). */
export const currentIsExtra = (env: Pick<PickerEnv, "lanes" | "current" | "pick" | "privateChat">): boolean =>
  extraChoices(env.lanes, env.privateChat).some((c) => c.target === env.current && samePick(env.pick, c.model!))

/** Rows in order: Default, Kun's Claude models, one per other ready lane, "More models", then (open) the other lanes' models. */
export function pickerRows(env: PickerEnv): PickerRow[] {
  const tr = t(env.isAr)
  const claude = laneOf(env.current) === "claude"
  const home: Target = claude ? env.current : KUN
  const rows: Omit<PickerRow, "number">[] = [
    {
      key: "default",
      kind: "default",
      label: tr(C.pickerDefault),
      desc: tr(C.pickerDefaultDesc),
      target: home,
      model: null,
      logo: logoOf(KUN, "claude"),
      current: claude && !env.pick?.model,
      choice: null,
    },
  ]
  for (const c of buildChoices(env.lanes)) {
    if (c.target !== KUN || c.keep || !c.model || isFable(c.model) || isFable(c.label)) continue
    const fam = familyOf(c.model) ?? familyOf(c.label)
    rows.push({
      key: `model:${c.model}`,
      kind: "model",
      label: c.label,
      desc: fam ? tr(FAMILY_DESC[fam]) : "",
      target: landing(c, env.current),
      model: c.model,
      logo: logoOf(KUN, c.model),
      current: claude && samePick(env.pick, c.model),
      choice: c,
    })
  }
  if (!env.privateChat) {
    for (const l of otherLanes(env.lanes)) {
      const keep = buildChoices([l]).find((c) => c.keep)!
      rows.push({
        key: `lane:${l.target}`,
        kind: "lane",
        label: l.name,
        desc: l.group === "seat" ? tr(C.seatHint) : tr(C.laneHint),
        target: l.target,
        model: null,
        logo: logoOf(l.target),
        current: env.current === l.target && !env.pick?.model,
        choice: keep,
      })
    }
    const extra = extraChoices(env.lanes, false)
    if (extra.length) {
      rows.push({ key: "more", kind: "more", label: tr(env.expanded ? C.pickerFewer : C.pickerMore), desc: "", target: KUN, model: null, logo: null, current: false, choice: null })
      if (env.expanded)
        for (const c of extra)
          rows.push({
            key: `model:${c.target}:${c.model}`,
            kind: "model",
            label: c.label,
            desc: c.lane,
            target: c.target,
            model: c.model,
            logo: logoOf(c.target, c.model),
            current: env.current === c.target && samePick(env.pick, c.model!),
            choice: c,
          })
    }
  }
  let n = 0
  return rows.map((r) => ({ ...r, number: r.kind === "more" ? null : ++n }))
}

/** Where the highlight starts: the row now in force, else the first. */
export const startKey = (rows: readonly PickerRow[]): string => (rows.find((r) => r.current) ?? rows[0])?.key ?? "default"

/** The index of the highlighted row; when its row went away, the first. */
export const highlightIndex = (rows: readonly PickerRow[], key: string): number => Math.max(0, rows.findIndex((r) => r.key === key))

/** One step up or down the rows, wrapping. */
export const moveIndex = (i: number, n: number, delta: 1 | -1): number => (n <= 0 ? 0 : (i + delta + n) % n)

/** The efforts a row's lane offers (none: no effort setting, and none for "More models"). */
export const effortsOf = (row: Pick<PickerRow, "kind" | "target">, lanes: readonly Lane[]): string[] =>
  row.kind === "more" ? [] : (lanes.find((l) => l.target === row.target)?.efforts ?? [])

/** The effort one step along `automatic, low, medium, …`, stopping at the ends. A value the lane no longer offers counts as automatic. */
export function cycleEffort(efforts: readonly string[], cur: string | null, delta: 1 | -1): string | null {
  if (!efforts.length) return cur
  const at = Math.max(0, cur ? efforts.indexOf(cur) + 1 : 0)
  const next = Math.min(efforts.length, Math.max(0, at + delta))
  return next === 0 ? null : efforts[next - 1]!
}

/** The effort line: "Medium effort  ←/→ to adjust", "Automatic effort …", or "No effort setting". */
export function effortLine(efforts: readonly string[], cur: string | null, isAr: boolean): { text: string; adjust: string } {
  const tr = t(isAr)
  if (!efforts.length) return { text: tr(C.effortNoneLine), adjust: "" }
  return { text: cur ? fill(tr(C.effortLine), { effort: isolate(cur.charAt(0).toUpperCase() + cur.slice(1)) }) : tr(C.effortAutoLine), adjust: tr(C.effortAdjust) }
}

export type PickerAction =
  | { type: "move"; delta: 1 | -1 }
  | { type: "digit"; n: number }
  | { type: "effort"; delta: 1 | -1 }
  | { type: "enter" }
  | { type: "chat" }
  | { type: "cancel" }

/** What a key does in the picker; null for any other (it is left alone). Held keys repeat only for the arrows. */
export function pickerKey(e: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; repeat?: boolean }, rtl: boolean): PickerAction | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null
  if (e.key === "ArrowDown") return { type: "move", delta: 1 }
  if (e.key === "ArrowUp") return { type: "move", delta: -1 }
  if (e.repeat) return null
  // In a right-to-left box the right arrow goes back, as on a slider.
  if (e.key === "ArrowRight") return { type: "effort", delta: rtl ? -1 : 1 }
  if (e.key === "ArrowLeft") return { type: "effort", delta: rtl ? 1 : -1 }
  if (e.key === "Enter") return { type: "enter" }
  if (e.key === "Escape" || e.key === "Tab") return { type: "cancel" }
  if (e.key === "s" || e.key === "S") return { type: "chat" }
  if (/^[1-9]$/.test(e.key)) return { type: "digit", n: Number(e.key) }
  return null
}

/** What saving a row means: the same match `/model <name>` makes, where it lands, and the effort when it was changed. */
export interface Selection {
  match: ModelMatch
  target: Target
  /** The effort to write: a level, null for automatic, or undefined when it was not touched. */
  effort?: string | null
}

/**
 * The selection for a row. `edits` are the efforts changed in the picker (by lane target), `saved` the effort each lane holds now:
 * an effort that equals what is held is not written again, so the reply does not name it.
 */
export function selectionOf(row: PickerRow, env: Pick<PickerEnv, "lanes">, edits: Readonly<Record<Target, string | null>>, saved: (t: Target) => string | null): Selection | null {
  if (row.kind === "more") return null
  const lane = env.lanes.find((l) => l.target === row.target) ?? null
  const match: ModelMatch = row.kind === "default" || !row.choice ? { kind: "auto", lane } : { kind: "pick", choice: row.choice }
  const target = row.target
  const edited = !!lane?.efforts.length && row.target in edits && edits[row.target] !== saved(row.target)
  return edited ? { match, target, effort: edits[row.target] } : { match, target }
}
