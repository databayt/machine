// sales — the CRM board's own logic: the stage columns, the optimistic move and the typed phone and note. Names sort by the page's language (Intl) and the typing is keystroke work, so this stays here.
import type { Company, CrmRecord, CrmStage } from "./types.ts"

/** The products and sub-areas a CRM board can be asked for (kun refuses the rest). */
export const REPOS = ["hogwarts", "mkan", "kun"] as const
export const SUBS = ["leads", "deals", "payments"] as const

/** The funnel ladder, in the order a school moves along it; a stage not listed sorts after, by name. */
export const LADDER = ["PROSPECT", "SHORTLISTED", "CONTACTED", "WARM", "DISCOVERY", "DEMO", "TRIAL", "PILOT", "NEGOTIATION", "PAID", "DORMANT"] as const
const ladderRank = (s: string): number => {
  const i = (LADDER as readonly string[]).indexOf(s)
  return i < 0 ? LADDER.length : i
}

export interface Group {
  stage: string
  companies: Company[]
}

/** Companies grouped by stage in ladder order; names sorted inside a group. */
export function groupByStage(companies: Company[]): Group[] {
  const by = new Map<string, Company[]>()
  for (const c of companies) by.set(c.stage, [...(by.get(c.stage) ?? []), c])
  return [...by.entries()]
    .sort(([a], [b]) => ladderRank(a) - ladderRank(b) || a.localeCompare(b))
    .map(([stage, list]) => ({ stage, companies: [...list].sort((x, y) => x.name.localeCompare(y.name) || x.id.localeCompare(y.id)) }))
}

/** The longest note the app sends (the Rust side refuses more). */
export const NOTE_MAX = 500

/** A note as it will be sent: trimmed and cut to [`NOTE_MAX`] characters (not bytes); blank → undefined. */
export function cleanNote(note: string): string | undefined {
  const t = [...note.trim()].slice(0, NOTE_MAX).join("")
  return t === "" ? undefined : t
}

export interface BoardGroup {
  stage: string
  records: CrmRecord[]
}

/**
 * The records under their stage, in the server's stage order (the product's own ladder, not ours). A stage with no record is left
 * out; a record whose stage the server did not list goes last under its own name. Names sort inside a group.
 */
export function boardGroups(stages: Pick<CrmStage, "id">[], records: CrmRecord[]): BoardGroup[] {
  const by = new Map<string, CrmRecord[]>()
  for (const r of records) by.set(r.stage, [...(by.get(r.stage) ?? []), r])
  const known = new Set(stages.map((s) => s.id))
  const order = [...stages.map((s) => s.id), ...[...by.keys()].filter((k) => !known.has(k)).sort()]
  return order
    .filter((id) => by.has(id))
    .map((stage) => ({ stage, records: [...(by.get(stage) ?? [])].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)) }))
}

/** The stage words a CRM stage id reads as: the plain copy, or the raw id for a stage kun adds later. */
export const stageKey = (stage: string): string => stage.toLowerCase()

/** A stage that asks for a yes first (the server's `why`); null when moving there is free or the stage is unknown. */
export const guardOf = (stages: CrmStage[], stage: string): CrmStage["why"] => stages.find((s) => s.id === stage)?.why ?? null

/** The records with one record's stage changed (the optimistic move); the input is untouched. */
export const withStage = (records: CrmRecord[], id: string, stage: string): CrmRecord[] => records.map((r) => (r.id === id ? { ...r, stage } : r))

/** Undoes an optimistic move, but only when the record is still where the move put it (a reload may already have corrected it). */
export const rollbackStage = (records: CrmRecord[], id: string, moved: string, back: string): CrmRecord[] =>
  records.map((r) => (r.id === id && r.stage === moved ? { ...r, stage: back } : r))

/** The options of a record's stage select: every stage of the server's list, plus the record's own when the list lacks it. */
export function stageOptions(stages: Pick<CrmStage, "id">[], current: string): string[] {
  const ids = stages.map((s) => s.id)
  return ids.includes(current) ? ids : [current, ...ids]
}

/**
 * A typed phone as kun takes it: international (`+249…` or `00249…`), 8 to 15 digits, the first not 0; sent as `+<digits>`.
 * Null for blank or anything else (the Rust side checks the same). The number is never kept or shown after it is sent.
 */
export function internationalPhone(text: string): string | null {
  const p = text.trim()
  if (!/^\+?[\d\s().-]+$/.test(p) || (p.includes("+") && !p.startsWith("+")) || p.length > 32) return null
  const digits = p.replace(/\D/g, "")
  const national = p.startsWith("+") ? digits : digits.startsWith("00") ? digits.slice(2) : null
  return national && national.length >= 8 && national.length <= 15 && !national.startsWith("0") ? `+${national}` : null
}

/** Mkan's deals and payments are made from a tenant's pick, so their phone is not editable here (kun refuses it). */
export const canEditPhone = (repo: string, sub: string): boolean => !(repo === "mkan" && sub !== "leads")
