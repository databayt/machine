export const EVENT_ASK = "permit://ask"
export const EVENT_DONE = "permit://done"

export const COPY = {
  en: { title: "Allow this step?", allow: "Allow", always: "Always in this chat", covers: (what: string) => `Always covers ${what}`, deny: "Deny", gone: "This step is no longer waiting.", plan: "The plan is ready", accept: "Accept and start", change: "Change it", changeWhat: "What should change?", sendChange: "Send the change", back: "Back", notNow: "Not now", unreadable: "Claude asked a question this card cannot show.", goOn: "Go on without it" },
  ar: { title: "أتسمح بهذه الخطوة؟", allow: "اسمح", always: "دائمًا في هذه المحادثة", covers: (what: string) => `«دائمًا» تشمل ${what}`, deny: "ارفض", gone: "لم تعد هذه الخطوة في الانتظار.", plan: "الخطة جاهزة", accept: "اعتمد وابدأ", change: "عدّلها", changeWhat: "ما الذي تريد تغييره؟", sendChange: "أرسل التعديل", back: "رجوع", notNow: "ليس الآن", unreadable: "سأل Claude سؤالًا لا تستطيع هذه البطاقة عرضه.", goOn: "تابع بدونه" },
} as const
