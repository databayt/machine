// chat — the queue of messages sent while a turn runs. Machine holds them and sends the oldest when the turn ends well; any lane.
// Pure: no React, no IPC (node --test src/components/chat/queue.test.ts).

/** One message waiting for the turn in front of it. */
export interface QueueItem {
  id: string
  text: string
  source: "typed" | "voice"
  dirs: string[]
}

/** The chat's queue; `paused` after a Stop or an error, until the person resumes or sends one now. */
export interface QueueState {
  items: QueueItem[]
  paused: boolean
}

/** How a turn ended. */
export type Ending = "ok" | "stopped" | "error"

export const EMPTY: QueueState = { items: [], paused: false }

/** The message goes to the end of the line; blank words are never queued. */
export function enqueue(q: QueueState, item: QueueItem): QueueState {
  return item.text.trim() ? { ...q, items: [...q.items, item] } : q
}

export const remove = (q: QueueState, id: string): QueueState => {
  const items = q.items.filter((x) => x.id !== id)
  return { items, paused: items.length ? q.paused : false }
}

/**
 * Edit: the row goes back to the box. The words already in the box are not lost: they take the row's place in the line.
 * `text` is what to put in the box (null when the id is not there).
 */
export function edit(q: QueueState, id: string, draft: string, newId: string): { state: QueueState; text: string | null } {
  const at = q.items.findIndex((x) => x.id === id)
  if (at < 0) return { state: q, text: null }
  const row = q.items[at]!
  const swap: QueueItem[] = draft.trim() && draft.trim() !== row.text.trim() ? [{ id: newId, text: draft.trim(), source: "typed", dirs: [] }] : []
  const items = [...q.items.slice(0, at), ...swap, ...q.items.slice(at + 1)]
  return { state: { items, paused: items.length ? q.paused : false }, text: row.text }
}

/** Send now: the row leaves the line (the caller stops the turn and sends it); the rest wait, no longer paused by this. */
export function take(q: QueueState, id: string): { state: QueueState; item: QueueItem | null } {
  const item = q.items.find((x) => x.id === id) ?? null
  if (!item) return { state: q, item: null }
  return { state: { items: q.items.filter((x) => x.id !== id), paused: q.paused }, item }
}

/**
 * A turn ended. Well: the oldest goes next. Stopped or failed: the line pauses (nothing is lost) and shows Resume.
 * A paused line stays paused.
 */
export function settle(q: QueueState, ending: Ending): { state: QueueState; next: QueueItem | null } {
  if (!q.items.length) return { state: { items: [], paused: false }, next: null }
  if (ending !== "ok" || q.paused) return { state: { ...q, paused: true }, next: null }
  return { state: { items: q.items.slice(1), paused: false }, next: q.items[0]! }
}

/** Resume: the line goes on from its oldest. */
export function resume(q: QueueState): { state: QueueState; next: QueueItem | null } {
  if (!q.items.length) return { state: EMPTY, next: null }
  return { state: { items: q.items.slice(1), paused: false }, next: q.items[0]! }
}

/** The line a row shows: one line of the words. */
export const rowText = (text: string): string => text.replace(/\s+/g, " ").trim()
