// chat — which plan the chat on screen runs on, as /free, /paid and shift+tab set it, until another chat opens. Null
// means Settings'. One value with listeners, so the mode line and the commands always show the same.
import { note } from "../intent/doing-pure.ts"

export type Pay = "free" | "paid"

let pay: Pay | null = null
const heard = new Set<() => void>()

const put = (next: Pay | null): void => {
  if (next === pay) return
  pay = next
  heard.forEach((f) => f())
}

export const chatPay = (): Pay | null => pay
export const setChatPay = (next: Pay): void => {
  note("choice", `route: ${next}`)
  put(next)
}
export const clearChatPay = (): void => put(null)
export const onChatPay = (f: () => void): (() => void) => {
  heard.add(f)
  return () => void heard.delete(f)
}
