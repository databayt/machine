// sales — the strings of a lane's facts (in Sending), ar + en. Keyed by the ids Rust sends (a lane's state, its next step, what its last progress was).
import type { Copy } from "../chat/config.ts"

export const laneCopy = {
  waits: { en: "Waits for", ar: "تنتظر" },
  sender: { en: "Sent from", ar: "ترسل من" },
  progress: { en: "Last progress", ar: "آخر تقدم" },
  next: { en: "Next step", ar: "الخطوة التالية" },
  noRecord: { en: "no record yet", ar: "لا سجل بعد" },
  stalled: { en: "Stalled", ar: "متوقفة" },
} satisfies Record<string, Copy>

/** What a lane waits for, by its state. */
export const waitsFor: Record<string, Copy> = {
  active: { en: "Nothing, it is sending", ar: "لا شيء، ترسل الآن" },
  "waiting-for-list": { en: "A list of who to write to", ar: "قائمة بمن نراسلهم" },
  "waiting-for-person": { en: "A person to approve and send", ar: "شخص يوافق ويرسل" },
  parked: { en: "Nothing, set aside on purpose", ar: "لا شيء، موقوفة عمدًا" },
}

/** The next step, by what Rust says comes next. */
export const nextStep: Record<string, Copy> = {
  send: { en: "Send the next messages", ar: "إرسال الرسائل التالية" },
  list: { en: "Build the list", ar: "بناء القائمة" },
  approve: { en: "A person reads and approves", ar: "يقرأ شخص ويوافق" },
  none: { en: "None", ar: "لا شيء" },
}

/** What the last progress was. */
export const progressKind: Record<string, Copy> = {
  drawn: { en: "a list was drawn", ar: "سُحبت قائمة" },
  approved: { en: "a list was approved", ar: "اعتُمدت قائمة" },
  "sent-today": { en: "messages went out", ar: "خرجت رسائل" },
}
