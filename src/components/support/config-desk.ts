// support — the live desk's words, ar + en: the queue columns, why a case waits, the trace, the «يجاوب لوحده» switch and the attachments.
import type { Copy } from "../chat/config.ts"

export const deskLiveCopy = {
  queueTitle: { en: "The queue", ar: "الطابور" },
  queueEmpty: { en: "Empty", ar: "فارغ" },
  queues: {
    new: { en: "New", ar: "جديدة" },
    thinking: { en: "Thinking", ar: "قيد التفكير" },
    waiting: { en: "Waiting", ar: "بانتظار" },
    sent: { en: "Sent", ar: "أُرسلت" },
    followup: { en: "Follow-up", ar: "متابعة" },
    done: { en: "Done", ar: "منتهية" },
  } satisfies Record<string, Copy>,
  waitReasons: {
    "needs-human": { en: "needs a person", ar: "تحتاج إنسانًا" },
    unsure: { en: "unsure", ar: "غير متأكد" },
    "fix-pending": { en: "fix waits", ar: "إصلاح ينتظر" },
    "too-old": { en: "too old", ar: "قديمة" },
    answered: { en: "answered", ar: "أُجيبت" },
    "caught-up": { en: "caught up", ar: "لا جديد" },
    "daily-cap": { en: "daily cap", ar: "حدّ اليوم" },
    "mac-busy": { en: "Mac busy", ar: "الجهاز مشغول" },
    "auto-off": { en: "auto is off", ar: "الآلي مطفأ" },
    "brain-failed": { en: "could not answer", ar: "تعذّرت الإجابة" },
    shadow: { en: "shadow", ar: "تجريبي" },
  } satisfies Record<string, Copy>,
  // the switch
  autoLabel: { en: "Answers by itself", ar: "يجاوب لوحده" },
  autoLive: { en: "on · sending", ar: "يعمل · يرسل" },
  autoShadow: { en: "on · shadow, nothing is sent", ar: "يعمل · تجريبي، لا شيء يُرسل" },
  autoPackOff: { en: "switch is on, the pack has not enabled sending", ar: "المفتاح يعمل، لكن الحزمة لم تفعّل الإرسال" },
  autoOff: { en: "off", ar: "مطفأ" },
  autoTurnOn: { en: "Turn on", ar: "شغّله" },
  autoTurnOff: { en: "Turn off", ar: "أطفئه" },
  autoUnknown: { en: "state unknown", ar: "الحالة غير معروفة" },
  // the trace
  traceTitle: { en: "What the loop did", ar: "ما فعلته الحلقة" },
  traceNone: { en: "No trace yet.", ar: "لا أثر بعد." },
  stations: {
    read: { en: "Read", ar: "قراءة" },
    understand: { en: "Understood", ar: "فهم" },
    check: { en: "Checked", ar: "تحقق" },
    answer: { en: "Answered", ar: "جواب" },
    send: { en: "Sent", ar: "إرسال" },
    followup: { en: "Follow-up", ar: "متابعة" },
    keep: { en: "Kept", ar: "حفظ" },
  } satisfies Record<string, Copy>,
  rollupTitle: { en: "This week's answers", ar: "أجوبة هذا الأسبوع" },
  rollupNone: { en: "No answers traced this week.", ar: "لا أجوبة مسجّلة هذا الأسبوع." },
  // attachments
  attachTitle: { en: "Goes with the reply", ar: "يُرسل مع الرد" },
  attachKinds: {
    video: { en: "Video", ar: "فيديو" },
    guide: { en: "Guide", ar: "دليل" },
  } satisfies Record<string, Copy>,
} satisfies Record<string, Copy | Record<string, Copy>>
