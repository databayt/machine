// menu — the queue of upcoming issues: pure ordering (node --test src/components/menu/queue.test.ts).
import type { Task } from "../tasks/types.ts"

export const MAX_CARDS = 6

interface View {
  mine: Task[]
  board: Task[]
}

/** Every issue once, in queue order: what I hold, the orders for me, the free board, others' last. */
function ordered(view: View, login: string | undefined): Task[] {
  const seen = new Set<string>()
  const out: Task[] = []
  const assigned = (t: Task) => !!login && t.assignee === login
  const free = (t: Task) => !t.holder || t.holder === login
  const all = [...view.mine, ...view.board]
  for (const t of [...view.mine, ...all.filter(assigned), ...view.board.filter(free), ...view.board.filter((x) => !free(x))]) {
    if (seen.has(t.id)) continue
    seen.add(t.id)
    out.push(t)
  }
  return out
}

/**
 * The upcoming issues: the ones I hold, then the orders assigned to me (even outside my departments),
 * then the free board in queue order, others' last. Each issue once.
 */
export function upcoming(view: View | null, login: string | undefined): Task[] {
  if (!view) return []
  return ordered(view, login).slice(0, MAX_CARDS)
}

/** A due date as a sortable number; none (or one that does not parse) sorts last. */
const dueAt = (t: Task): number => {
  const n = t.kun.due ? Date.parse(t.kun.due) : Number.NaN
  return Number.isNaN(n) ? Number.POSITIVE_INFINITY : n
}

/**
 * The two groups the Issues view draws. Due: what I hold or what was made for me, the soonest due
 * date first (no date last, then queue order). Queued: the rest, in queue order. Each issue once.
 */
export function groups(view: View | null, login: string | undefined): { due: Task[]; queued: Task[] } {
  if (!view) return { due: [], queued: [] }
  const mineIds = new Set(view.mine.map((t) => t.id))
  const mine = (t: Task) => mineIds.has(t.id) || (!!login && (t.holder === login || t.assignee === login))
  const all = ordered(view, login)
  // Array.sort is stable: equal dates keep the queue order.
  const due = all.filter(mine).sort((a, b) => dueAt(a) - dueAt(b))
  const queued = all.filter((t) => !mine(t))
  return { due: due.slice(0, MAX_CARDS), queued: queued.slice(0, MAX_CARDS) }
}
