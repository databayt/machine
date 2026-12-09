// sales — who owns a school and whose rows "Mine" shows. Names sort the way the page's language sorts them (Intl), so this stays here.
import type { Company } from "./types.ts"

export interface Owner {
  id: string
  name: string
}

/** company id → its owner, for the companies that have one with a name. */
export function ownerMap(companies: Company[]): Record<string, Owner> {
  const out: Record<string, Owner> = {}
  for (const c of companies) if (c.ownerId && c.owner) out[c.id] = { id: c.ownerId, name: c.owner }
  return out
}

/** The distinct owners of a set of companies, by name. */
export function ownersOf(companies: Company[]): Owner[] {
  const by = new Map<string, Owner>()
  for (const c of companies) if (c.ownerId && c.owner) by.set(c.ownerId, { id: c.ownerId, name: c.owner })
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
}

const squash = (s: string): string => s.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]/g, "")

/** The owner this login is: the member whose name equals the login or begins it (login "moutaz-x" is "Moutaz"); null when none or several do. */
export function ownerForLogin(owners: Owner[], login: string): Owner | null {
  const l = squash(login)
  if (l.length < 3) return null
  const hits = owners.filter((o) => {
    const n = squash(o.name.split(/\s+/)[0] ?? "")
    return n.length >= 3 && (n === l || l.startsWith(n) || n.startsWith(l))
  })
  return hits.length === 1 ? hits[0] : null
}

/** Whose rows "Mine" shows: the login's own member, else the owner the person picked (while still an owner of something). */
export function mineOwnerId(owners: Owner[], login: string, picked: string | null): string | null {
  return ownerForLogin(owners, login)?.id ?? (picked && owners.some((o) => o.id === picked) ? picked : null)
}

/** The rows of the owner `mine`; with no owner chosen, nothing is hidden. */
export function filterMine<T extends { companyId: string }>(rows: T[], owners: Record<string, Owner>, mine: string | null): T[] {
  return mine ? rows.filter((r) => owners[r.companyId]?.id === mine) : rows
}

/** "Mine" starts on for a teammate's laptop once there is someone to filter to; a person's own choice wins. */
export const mineDefault = (teammate: boolean, saved: string | null): boolean => (saved === "on" ? true : saved === "off" ? false : teammate)
