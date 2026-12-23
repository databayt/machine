// gabriel — a plan's run has come to an end, said to the home chat, which joins the steps' answers into one (chat/use-plan-join.ts).
// A DOM CustomEvent, so the card needs nothing of the chat.
export interface PlanEnded {
  parent: string
  /** What the person asked for. */
  ask: string
  /** Nobody pressed for it: the run ended by itself. The chat joins these only with the one-request path on. */
  auto?: boolean
}

const EVENT = "kun:plan-ended"
const KEY = "kun.plan.joined"
const KEEP = 50

const joined = (): string[] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]")
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []
  } catch {
    return []
  }
}

/** The answers of this plan were joined before: opening its card again does not pay for it twice. */
export const wasJoined = (parent: string): boolean => joined().includes(parent)
export function noteJoined(parent: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...joined().filter((p) => p !== parent), parent].slice(-KEEP)))
  } catch {
    // no storage: at worst it is joined again
  }
}

export const sayEnded = (p: PlanEnded): void => void window.dispatchEvent(new CustomEvent<PlanEnded>(EVENT, { detail: p }))
export function onEnded(fn: (p: PlanEnded) => void): () => void {
  const h = (e: Event) => fn((e as CustomEvent<PlanEnded>).detail)
  window.addEventListener(EVENT, h)
  return () => window.removeEventListener(EVENT, h)
}
