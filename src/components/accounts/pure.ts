// accounts — the pure half: how the rows are grouped, toned and linked, and which owner a plan is for (no React, no IPC,
// so node can test it).
import type { Copy } from "../chat/config.ts"
import { CATEGORIES, categoryCopy, copy } from "./config.ts"
import type { AccountRow, BrandRef, RecipeRow } from "./types.ts"

export type Tone = "red" | "amber" | "green" | "gray" | "blue"

/** The dot an account wears: green is ready, red lacks keys, amber is near its renewal, blue is in use but not recorded. */
export function toneOf(state: string): Tone {
  switch (state) {
    case "ok":
      return "green"
    case "missing":
      return "red"
    case "expiring":
      return "amber"
    case "unrecorded":
      return "blue"
    default:
      return "gray"
  }
}

/** Sort rank inside a group: what needs a look first. */
const RANK: Record<string, number> = { missing: 0, expiring: 1, unrecorded: 2, unknown: 3, ok: 4 }
export const rankOf = (state: string): number => RANK[state] ?? 3

export interface Group<T> {
  category: string
  items: T[]
}

/** Groups by category in the screen's order (known categories first, then any other, then `other`); empty groups are dropped. */
export function groupBy<T>(items: T[], categoryOf: (x: T) => string | null): Group<T>[] {
  const by = new Map<string, T[]>()
  for (const x of items) {
    const c = categoryOf(x) ?? "other"
    by.set(c, [...(by.get(c) ?? []), x])
  }
  const known = [...CATEGORIES] as string[]
  const rank = (c: string) => (known.includes(c) ? known.indexOf(c) : c === "other" ? 1e6 : 1e3)
  return [...by.entries()].sort(([a], [b]) => rank(a) - rank(b)).map(([category, list]) => ({ category, items: list }))
}

/** One entry of the list: a ledger row, or a recipe whose CLI works here with no ledger row. */
export interface Entry {
  key: string
  /** The recipe a tap opens; null for a ledger row without one. */
  recipe: string | null
  /** The owner a tap opens the plan for, when the row says it (a brand's account); else the recipe's first. */
  target: string | null
  label: string
  /** The recipe's title when it differs from the label. */
  sub: string | null
  category: string | null
  state: string
  keysPresent: number
  keysTotal: number
  renewAt: string | null
}

export interface View {
  /** The entity's accounts, by category. */
  accounts: Group<Entry>[]
  /** Recipes with no account yet, by category. */
  catalog: Group<RecipeRow>[]
}

/** The brand a ledger row is for, by kun's own rule: its service is `<recipe>-<brand id>` and the entity lists that brand. */
export function brandTarget(service: string, recipe: string | null, brands: BrandRef[]): string | null {
  if (!recipe || !service.startsWith(`${recipe}-`)) return null
  const id = service.slice(recipe.length + 1)
  return brands.some((b) => b.id === id) ? `brand:${id}` : null
}

export function buildView(rows: AccountRow[], unrecorded: string[], recipes: RecipeRow[], brands: BrandRef[] = []): View {
  const used = new Set(rows.map((r) => r.recipe).filter((r): r is string => !!r))
  const entries: Entry[] = rows.map((r) => ({
    key: `row:${r.service}:${r.recipe ?? ""}`,
    recipe: r.recipe,
    target: brandTarget(r.service, r.recipe, brands),
    label: r.service,
    sub: r.title && r.title !== r.service ? r.title : null,
    category: r.category,
    state: r.state,
    keysPresent: r.keysPresent,
    keysTotal: r.keysTotal,
    renewAt: r.renewAt,
  }))
  const loose = recipes.filter((r) => !used.has(r.id) && unrecorded.includes(r.id))
  for (const r of loose) {
    entries.push({ key: `recipe:${r.id}`, recipe: r.id, target: null, label: r.title, sub: null, category: r.category, state: "unrecorded", keysPresent: 0, keysTotal: 0, renewAt: null })
  }
  entries.sort((a, b) => rankOf(a.state) - rankOf(b.state) || a.label.localeCompare(b.label))
  const open = recipes.filter((r) => !used.has(r.id) && !unrecorded.includes(r.id))
  return { accounts: groupBy(entries, (e) => e.category), catalog: groupBy(open, (r) => r.category) }
}

/** The owners a recipe offers, as plan targets: `org`, `person`, and one `brand:<id>` per brand of the entity. */
export function targetsOf(owners: string[], brands: BrandRef[]): string[] {
  const out: string[] = []
  for (const o of ["org", "person"]) if (owners.includes(o)) out.push(o)
  if (owners.includes("brand")) out.push(...brands.map((b) => `brand:${b.id}`))
  return out
}

/** The asked target when the recipe offers it, else the first (org first, as kun does). */
export function pickTarget(asked: string | null, options: string[]): string | null {
  return asked && options.includes(asked) ? asked : (options[0] ?? null)
}

export function targetLabel(target: string, brands: BrandRef[], isAr: boolean): string {
  if (target.startsWith("brand:")) {
    const b = brands.find((x) => x.id === target.slice(6))
    return b?.name || target.slice(6)
  }
  const c: Copy = target === "org" ? copy.org : copy.person
  return isAr ? c.ar : c.en
}

export const categoryLabel = (category: string, isAr: boolean): string => {
  const c = categoryCopy[category]
  return c ? (isAr ? c.ar : c.en) : category
}

export const itemHref = (lang: string, id: string, target?: string | null): string =>
  `/${lang}/accounts/?item=${encodeURIComponent(id)}${target ? `&for=${encodeURIComponent(target)}` : ""}`

/** The worst state among the rows of one recipe, or null when it has none. */
export function stateOf(recipe: string, rows: AccountRow[], unrecorded: string[]): string | null {
  const mine = rows.filter((r) => r.recipe === recipe).map((r) => r.state)
  if (mine.length === 0) return unrecorded.includes(recipe) ? "unrecorded" : null
  return [...mine].sort((a, b) => rankOf(a) - rankOf(b))[0]
}
