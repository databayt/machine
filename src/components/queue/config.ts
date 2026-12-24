// queue — the screen's words, ar + en.
import type { Copy } from "../chat/config.ts"

/** The address every sales email leaves from. */
export const FROM = "sales@databayt.org"

/** The script's limits, checked again in rust. */
export const MAX_SUBJECT = 150
export const MAX_BODY = 4000

export const brandNames: Record<string, Copy> = {
  hogwarts: { en: "Hogwarts", ar: "هوجورتس" },
  databayt: { en: "Databayt", ar: "داتابيت" },
}

export const copy = {
  title: { en: "Queue", ar: "قائمة الإرسال" },
  sentToday: { en: "{n} of {cap} sent today", ar: "أُرسل اليوم {n} من {cap}" },
  all: { en: "All", ar: "الكل" },
  brand: { en: "Brand", ar: "العلامة" },
  refresh: { en: "Refresh", ar: "حدّث" },
  mailboxes: { en: "Mailboxes", ar: "صناديق البريد" },
  waiting: { en: "Waiting", ar: "بالانتظار" },
  held: { en: "Held", ar: "موقوفة" },
  sent: { en: "Sent", ar: "المرسلة" },
  followup: { en: "Follow-up", ar: "متابعة" },
  heldState: { en: "Held", ar: "موقوفة" },
  edited: { en: "Edited", ar: "معدّلة" },
  bounced: { en: "Bounced", ar: "ارتدّت" },
  failed: { en: "Failed", ar: "لم تُرسل" },
  off: { en: "Sending is off", ar: "الإرسال متوقف" },
  needsPerson: { en: "needs a person", ar: "تحتاج إلى شخص" },
  away: { en: "The queue is on the Mac that sends.", ar: "قائمة الإرسال على جهاز ماك الذي يرسل." },
  empty: { en: "No email in the queue.", ar: "لا رسائل في القائمة." },
  noSelection: { en: "Choose an email", ar: "اختر رسالة" },
  gone: { en: "This email is no longer in the queue.", ar: "لم تعد هذه الرسالة في القائمة." },
  locked: { en: "This email can no longer be changed.", ar: "لم يعد تغيير هذه الرسالة ممكناً." },
  to: { en: "To", ar: "إلى" },
  from: { en: "From", ar: "من" },
  subject: { en: "Subject", ar: "الموضوع" },
  body: { en: "Message", ar: "نص الرسالة" },
  back: { en: "Back", ar: "رجوع" },
  edit: { en: "Edit", ar: "عدّل" },
  save: { en: "Save", ar: "احفظ" },
  saving: { en: "Saving…", ar: "جارٍ الحفظ…" },
  cancel: { en: "Cancel", ar: "إلغاء" },
  hold: { en: "Hold", ar: "أوقف" },
  release: { en: "Release", ar: "أطلق" },
  top: { en: "Send first", ar: "أرسلها أولاً" },
  discardTitle: { en: "Discard your changes?", ar: "تجاهل تعديلاتك؟" },
  discardText: { en: "The words you wrote are not saved.", ar: "الكلمات التي كتبتها لم تُحفظ." },
  discard: { en: "Discard", ar: "تجاهل" },
  keep: { en: "Keep writing", ar: "تابع الكتابة" },
  noSubject: { en: "Subject is empty.", ar: "الموضوع فارغ." },
  longSubject: { en: "Subject is longer than 150 characters.", ar: "الموضوع أطول من 150 حرفاً." },
  noBody: { en: "Message is empty.", ar: "نص الرسالة فارغ." },
  longBody: { en: "Message is longer than 4000 characters.", ar: "نص الرسالة أطول من 4000 حرف." },
} satisfies Record<string, Copy>
