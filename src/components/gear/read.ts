// gear/read — the small readers the gear's parsers share: the `{ en, ar }` pair and the guards that turn kun's JSON into typed values.
export interface L {
  en: string
  ar: string
}

export type Obj = Record<string, unknown>
export const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v)
export const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null)

/** `{ en, ar }` (either may be missing: the other fills in) or a plain string. */
export function lab(v: unknown): L | null {
  if (typeof v === "string") return v.trim() ? { en: v, ar: v } : null
  if (!isObj(v)) return null
  const en = str(v.en)
  const ar = str(v.ar)
  const one = en ?? ar
  return one ? { en: en ?? one, ar: ar ?? one } : null
}
