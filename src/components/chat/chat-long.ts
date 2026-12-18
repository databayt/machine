// chat — Long, chosen beside the lane: the next message is held as a goal and nothing starts until the person says yes (run-extras.tsx).
// Until another chat opens. Pure: no React, no IPC (node --test src/components/chat/chat-long.test.ts).

/** A message held as a goal: its words alone, and the place it was sent from. */
export interface HeldGoal {
  goal: string
  repo: string
  dept: string
  /** Files or cards were attached: they do not go along, and the question says so. */
  left: boolean
}
export interface LongState {
  on: boolean
  held: HeldGoal | null
}

const OFF: LongState = { on: false, held: null }
let state = OFF
const heard = new Set<() => void>()
const put = (next: LongState): void => {
  state = next
  heard.forEach((f) => f())
}

export const chatLong = (): LongState => state
export const setChatLong = (on: boolean): void => put({ on, held: null })
export const holdGoal = (held: HeldGoal): void => put({ on: true, held })
export const clearChatLong = (): void => {
  if (state !== OFF) put(OFF)
}
export const onChatLong = (f: () => void): (() => void) => {
  heard.add(f)
  return () => void heard.delete(f)
}

/** The longest goal (long/config.rs TYPED_MAX): a longer one is refused, never cut. */
export const GOAL_MAX = 2000

/** Why a message cannot be a long goal, or null. A client record never goes to an issue, and a run needs its repo. */
export const goalStop = (goal: string, repo: string | null, priv: boolean): "private" | "repo" | "long" | "empty" | null =>
  priv ? "private" : !repo ? "repo" : !goal.trim() ? "empty" : [...goal].length > GOAL_MAX ? "long" : null
