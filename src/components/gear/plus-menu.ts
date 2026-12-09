// gear/plus-menu — the "+" menu rows and the focus group (sub-department and block) of the gear's first row.
import { isObj, type L, lab, str } from "./read.ts"

// ---- the plus menu ----------------------------------------------------------------------------------

/** One row of the "+" menu. `attach`: a picker; `action`: a formula that fills the box; `source`: opens a tab of the gear. */
export interface PlusRow {
  kind: "attach" | "action" | "source"
  id: string
  label: L | null
}

/**
 * The `plus` list. It arrives even in an `{ error: "no settings", plus: [...] }` answer, so it is read on its own.
 * Null: kun sent no `plus` key (an older kun), and the composer shows its five rows.
 */
export function parsePlus(raw: unknown): PlusRow[] | null {
  if (!isObj(raw) || !Array.isArray(raw.plus)) return null
  const rows: PlusRow[] = []
  for (const r of raw.plus) {
    if (!isObj(r)) continue
    const id = str(r.id)
    if (!id || (r.kind !== "attach" && r.kind !== "action" && r.kind !== "source")) continue
    rows.push({ kind: r.kind, id, label: lab(r.label) })
  }
  return rows
}

/** What the composer can do with a row. */
export interface PlusHandlers {
  /** The attach ids it has a picker for. */
  attach: readonly string[]
  /** The formula ids of the department (the slash menu's). */
  formulas: readonly string[]
  /** Whether a source row can open the gear. */
  source: boolean
}

/** The rows that have a handler, in kun's order; an unknown attach id, a formula nobody knows or a source with no tab drop out. */
export function usablePlus(rows: PlusRow[], have: PlusHandlers): PlusRow[] {
  return rows.filter((r) => (r.kind === "attach" ? have.attach.includes(r.id) : r.kind === "action" ? have.formulas.includes(r.id) : have.source))
}

// ---- the focus group ----------------------------------------------------------------------------------

/** The sub-department and block the person is focused on: the selects at the start of the gear's first row, before kun's tabs. */
export interface GearFocus {
  /** The department's title, for "All of …". */
  deptTitle: L
  subs: { name: string; title: L }[]
  sub: string
  /** The pack's default sub: with one the sub select has no "All of ..." row. Null: it keeps the row. */
  defaultSub: string | null
  onSub: (sub: string) => void
  /** The repo's block names. */
  blocks: string[]
  block: string
  onBlock: (block: string) => void
}

/** Whether there is anything to focus on: a sub-department to pick, or a block. */
export const hasFocus = (f: Pick<GearFocus, "subs" | "blocks"> | null | undefined): f is GearFocus => !!f && (f.subs.length > 0 || f.blocks.length > 0)
