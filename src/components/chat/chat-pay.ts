// chat — which plan the chat on screen runs on, as /free and /paid set it, until another chat opens. Null means Settings'.
export type Pay = "free" | "paid"

let pay: Pay | null = null

export const chatPay = (): Pay | null => pay
export const setChatPay = (next: Pay): void => void (pay = next)
export const clearChatPay = (): void => void (pay = null)
