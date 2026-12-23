// chat — the mode of the chat on screen: what shift+tab set, until another chat opens. Null means Settings'. With listeners, so the line
// beside the selects (mode-line.tsx) always says what the next message is sent with.
import { runState } from "./actions"
import { note } from "../intent/doing-pure"
import { chatLong, setChatLong } from "./chat-long"
import { chatPay, clearChatPay, setChatPay } from "./chat-pay"
import { type Mode, type Offer, nextStop, startMode, stopOf } from "./permission-pure"

let mode: Mode | null = null
const heard = new Set<() => void>()
const put = (next: Mode | null): void => {
  if (next === mode) return
  mode = next
  if (next) note("choice", `mode: ${next}`)
  heard.forEach((f) => f())
}

export const chatMode = (): Mode | null => mode
export const clearChatMode = (): void => put(null)
export const onChatMode = (f: () => void): (() => void) => {
  heard.add(f)
  return () => void heard.delete(f)
}

/** The mode Settings starts a chat in, and whether this profile may bypass. */
export async function modeStart(): Promise<{ mode: Mode; bypass: boolean }> {
  const run = await runState()
  const bypass = run?.bypass_allowed ?? true
  return { mode: startMode(run?.permission, bypass), bypass }
}

// Every press of shift+tab, counted: the line beside the selects shows for a moment on each one, even when the mode stayed.
let presses = 0
const pressed = new Set<() => void>()
export const modePresses = (): number => presses
export const onModePress = (f: () => void): (() => void) => {
  pressed.add(f)
  return () => void pressed.delete(f)
}
const press = (): void => {
  presses += 1
  pressed.forEach((f) => f())
}

/** Moves the chat to the next stop. Free and Long run on Settings' mode, and moving on turns them off. */
export async function cycleMode(offer: Omit<Offer, "bypass">): Promise<void> {
  const start = await modeStart()
  // A held goal is waiting for its yes: changing Long now would drop the person's words.
  if (chatLong().held) return press()
  const next = nextStop(stopOf(mode ?? start.mode, chatPay() === "free", chatLong().on), { ...offer, bypass: start.bypass })
  if (chatLong().on !== (next === "long")) setChatLong(next === "long")
  if (next === "free") setChatPay("free")
  else if (chatPay() === "free") clearChatPay()
  put(next === "free" || next === "long" ? null : next)
  press()
}

/** A plan was accepted: a chat that was planning goes back to the mode it starts in, and to auto when that one plans too. */
export async function leavePlan(): Promise<void> {
  if (mode !== "plan") return
  put((await runState())?.permission === "plan" ? "auto" : null)
}
