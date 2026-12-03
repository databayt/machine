// repositories — the selection's pure half: what a pick is and how a click changes the list.
// No imports, so `node --test` loads it.

/** A repo picked as chat context. */
export interface PickedRepo {
  /** `databayt/hogwarts` for an org repo, `owner/name` for a reference. */
  key: string
  title: string
  url: string
  /** Where the clone is on this computer, when it is cloned. */
  local?: string
}

/** A click: picks the repo, or unpicks it when it is already picked. */
export function togglePick(have: PickedRepo[], p: PickedRepo): PickedRepo[] {
  return have.some((h) => h.key === p.key) ? have.filter((h) => h.key !== p.key) : [...have, p]
}

/** What storage held, or garbage: only well-formed picks survive, once each. */
export function parsePicked(raw: string | null): PickedRepo[] {
  if (!raw) return []
  try {
    const list: unknown = JSON.parse(raw)
    if (!Array.isArray(list)) return []
    const out: PickedRepo[] = []
    for (const v of list) {
      if (!v || typeof v !== "object") continue
      const { key, title, url, local } = v as Record<string, unknown>
      if (typeof key !== "string" || typeof title !== "string" || typeof url !== "string") continue
      if (out.some((o) => o.key === key)) continue
      out.push({ key, title, url, ...(typeof local === "string" ? { local } : {}) })
    }
    return out
  } catch {
    return []
  }
}
