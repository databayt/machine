export const EVENT_ASK = "permit://ask"
export const EVENT_DONE = "permit://done"

export const COPY = {
  en: { title: "Allow this step?", allow: "Allow", always: "Always in this chat", covers: (what: string) => `Always covers ${what}`, deny: "Deny", gone: "This step is no longer waiting." },
  ar: { title: "أتسمح بهذه الخطوة؟", allow: "اسمح", always: "دائمًا في هذه المحادثة", covers: (what: string) => `«دائمًا» تشمل ${what}`, deny: "ارفض", gone: "لم تعد هذه الخطوة في الانتظار." },
} as const
