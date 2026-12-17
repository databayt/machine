// chat — the mode of the chat on screen: what shift+tab set, until another chat opens. Null means Settings'.
import { runState } from "./actions"
import { type Mode, isMode, nextMode } from "./permission-pure"

let mode: Mode | null = null

export const chatMode = (): Mode | null => mode
export const clearChatMode = (): void => void (mode = null)

/** Moves to the next mode and returns it. */
export async function cycleMode(): Promise<Mode> {
  const run = await runState()
  const start = isMode(run?.permission) ? run.permission : "bypass"
  mode = nextMode(mode ?? start, run?.bypass_allowed ?? true)
  return mode
}

/** A plan was accepted: a chat that was planning goes back to the mode it starts in, and to auto when that one plans too. */
export async function leavePlan(): Promise<void> {
  if (mode !== "plan") return
  mode = (await runState())?.permission === "plan" ? "auto" : null
}
