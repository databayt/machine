// social — "Change with Kun": the waiting draft attached to the chat box. While it is attached, the next message of that department
// goes to the draft refine (3 to 1000 characters) instead of the agent. The pure rule is `routeRefine`; the one-slot store is below.
import { useSyncExternalStore } from "react"

export const REFINE_DEPT = "marketing"
export const REFINE_MIN = 3
export const REFINE_MAX = 1000

export type RefineTarget = { id: string; brand: string; /** The name on the chip. */ label: string; turn: number; dept: string }

export type Route = { kind: "agent" } | { kind: "short" } | { kind: "refine"; body: { parentId: string; instruction: string } }

/** Where a message goes: the agent unless a draft is attached in this department; then the refine, or "short" (the words stay in the box). */
export function routeRefine(text: string, target: RefineTarget | null, dept: string): Route {
  if (!target || target.dept !== dept) return { kind: "agent" }
  const instruction = text.trim()
  const n = [...instruction].length
  return n < REFINE_MIN || n > REFINE_MAX ? { kind: "short" } : { kind: "refine", body: { parentId: target.id, instruction } }
}

let target: RefineTarget | null = null
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

export const getRefineTarget = (): RefineTarget | null => target
export function setRefineTarget(t: RefineTarget | null) {
  target = t
  listeners.forEach((l) => l())
}
export const useRefineTarget = (): RefineTarget | null => useSyncExternalStore(subscribe, getRefineTarget, () => null)
