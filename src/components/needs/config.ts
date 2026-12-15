// needs — the screen's words (ar + en) and its refresh rhythm.
import type { Copy } from "../chat/config"
import type { Kind } from "./pure"

export const REFRESH_MS = 60_000

export const COPY = {
  title: { en: "Queue issues", ar: "مهام الطابور" },
  empty: { en: "The queue is empty.", ar: "الطابور فارغ." },
  back: { en: "Back", ar: "رجوع" },
  onGithub: { en: "Open on GitHub", ar: "افتح على GitHub" },
  partial: { en: "Could not read:", ar: "تعذّرت قراءة:" },
  sources: {
    chats: { en: "chats", ar: "المحادثات" },
    issues: { en: "issues", ar: "المهام" },
    reports: { en: "reports", ar: "البلاغات" },
    social: { en: "social drafts", ar: "مسودات النشر" },
  },
  take: { en: "Take", ar: "قبول" },
  reject: { en: "Reject", ar: "رفض" },
  reasonPlaceholder: { en: "Why? (required)", ar: "السبب (مطلوب)" },
  confirm: { en: "Confirm", ar: "تأكيد" },
  cancel: { en: "Cancel", ar: "إلغاء" },
  judge: { en: "Judge:", ar: "رأي الحَكَم:" },
  failedAct: { en: "Could not do that:", ar: "تعذّر التنفيذ:" },
} satisfies Record<string, Copy | Record<string, Copy>>

/** The line under each kind of row. */
export const KIND: Record<Kind, Copy> = {
  "chat-question": { en: "A chat asked you a question", ar: "محادثة تنتظر ردك" },
  "chat-limit": { en: "An agent hit its usage limit", ar: "وكيل بلغ حد الاستخدام" },
  "issue-human": { en: "Needs a person", ar: "تحتاج إلى شخص" },
  "issue-review": { en: "Waiting for your review", ar: "بانتظار مراجعتك" },
  "report-hold": { en: "A report needs your call", ar: "بلاغ ينتظر قرارك" },
  draft: { en: "A draft waits for your yes", ar: "مسودة تنتظر موافقتك" },
  "main-red": { en: "Delivery", ar: "التسليم" },
}
