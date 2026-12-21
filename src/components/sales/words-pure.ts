// sales — the pure half of Messages: suggestions per target, openers per lane, who may do what. No DOM (node --test src/components/sales/words-pure.test.ts).
import type { Opener, Suggestion, SuggestTarget } from "./types.ts"

/** A list from an answer that is either the list itself or an object holding it under `key`; anything else is empty. */
export function listOf<T>(raw: unknown, key: string): T[] {
  if (Array.isArray(raw)) return raw as T[]
  const inner = raw && typeof raw === "object" ? (raw as Record<string, unknown>)[key] : null
  return Array.isArray(inner) ? (inner as T[]) : []
}

/** One string per target, so two suggestions about the same words can be told from the rest. */
export const targetKey = (t: SuggestTarget): string => (t.kind === "opener" ? `opener:${t.id}` : `funnel:${t.brand}:${t.path}`)

export const openerTarget = (id: string): SuggestTarget => ({ kind: "opener", id })
export const funnelTarget = (brand: string, path: string): SuggestTarget => ({ kind: "funnel", brand, path })

/** The suggestions still waiting, in the order kun sent them (newest first). */
export const waitingOf = (all: Suggestion[]): Suggestion[] => all.filter((s) => s.state === "waiting")

/** The waiting ones of one kind; funnel ones also of one brand. Openers carry no brand, so all of them show. */
export function waitingFor(all: Suggestion[], kind: "opener" | "funnel", brand: string): Suggestion[] {
  return waitingOf(all).filter((s) => s.target.kind === kind && (s.target.kind === "opener" || s.target.brand === brand))
}

/** Whether a target already has a waiting suggestion, by whom. */
export const waitingBy = (all: Suggestion[], target: SuggestTarget): Suggestion[] => waitingOf(all).filter((s) => targetKey(s.target) === targetKey(target))

/** Only the author may take a suggestion back, and only while it waits; the owner's Mac may always (kun's rule). */
export const canRemove = (s: Pick<Suggestion, "by" | "state">, login: string | null, owner: boolean): boolean => s.state === "waiting" && (owner || (login !== null && s.by === login))

/** The owner's Mac decides; a teammate's computer never does. Unknown (not read yet) is no. */
export const canDecide = (me: { teammate: boolean } | null): boolean => me !== null && !me.teammate

/** The text direction of a message by its language. */
export const dirOf = (lang: string): "rtl" | "ltr" => (lang.toLowerCase().startsWith("ar") ? "rtl" : "ltr")

/** What a suggestion is about, in one short word: the opener's id or the stage and part of the funnel. */
export const targetText = (t: SuggestTarget): string => (t.kind === "opener" ? t.id : `${t.brand} · ${t.path}`)

/** The send is allowed: a changed text, one to 4000 characters, and no control characters. */
export function canSend(before: string, body: string): boolean {
  const b = body.trim()
  return b.length > 0 && b.length <= 4000 && b !== before.trim() && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(body)
}

/** The openers by lane, lanes in the order they first appear, the active ones first inside each. */
export function openersByLane(items: Opener[]): [string, Opener[]][] {
  const out = new Map<string, Opener[]>()
  for (const o of items) out.set(o.lane, [...(out.get(o.lane) ?? []), o])
  return [...out].map(([lane, list]) => [lane, [...list].sort((a, b) => Number(b.active === true) - Number(a.active === true))])
}

/** The opener with this id, or null. */
export const openerById = (items: Opener[] | null, id: string): Opener | null => items?.find((o) => o.id === id) ?? null
