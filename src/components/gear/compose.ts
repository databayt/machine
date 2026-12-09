// gear/compose — what `station compose` made of the panel's choices, and the words they add to the request.
import { isObj, type L, lab, str } from "./read.ts"

/** What `station compose` made of the choices. `formula` is null when they compose no request. */
export interface Composed {
  formula: string | null
  route: string | null
  record: string | null
  picks: Record<string, string>
  /** Formula slots; may hold the reserved `new: "1"`, which only a fill may carry. */
  set: Record<string, string>
  sentence: L
  keywords: string[]
  tools: string[]
  workflow: string | null
  missing: string[]
}

/**
 * The panel's choices as words for the request, when they compose no formula (Marketing's Post tab: brand, channel, type): the
 * request carries them or they are lost. A composed formula already carries its own; no choices, no words.
 */
export function panelChoices(c: Pick<Composed, "formula" | "picks" | "sentence"> | null, isAr: boolean): string {
  const keys = c && !c.formula ? Object.keys(c.picks) : []
  if (!c || keys.length === 0) return ""
  const line = isAr ? c.sentence.ar : c.sentence.en
  return `\n\n## Panel choices\n${line ? `- ${line}\n` : ""}- ${keys.map((k) => `${k}: ${c.picks[k]}`).join(", ")}`
}

function strMap(v: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (isObj(v)) for (const [k, x] of Object.entries(v)) if (typeof x === "string") out[k] = x
  return out
}

const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [])

/** The `station compose` JSON; null on an error answer or anything that is not an object. */
export function parseCompose(raw: unknown): Composed | null {
  if (!isObj(raw) || raw.error) return null
  return {
    formula: str(raw.formula),
    route: str(raw.route),
    record: str(raw.record),
    picks: strMap(raw.picks),
    set: strMap(raw.set),
    sentence: lab(raw.sentence) ?? { en: "", ar: "" },
    keywords: strs(raw.keywords),
    tools: strs(raw.tools),
    workflow: str(raw.workflow),
    missing: strs(raw.missing),
  }
}

/** `new` is reserved: it goes to a fill only, never into the slots every later fill inherits. */
export function withoutNew(set: Record<string, string>): Record<string, string> {
  const { new: _n, ...rest } = set
  return rest
}

