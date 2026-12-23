// sales — the strings of Sales > Going out, ar + en. People read "queue" and "batch", never "wave".
import type { Copy } from "../chat/config.ts"

export const outCopy = {
  loading: { en: "Loading…", ar: "جارٍ التحميل…" },
  failed: { en: "Could not read what goes out today:", ar: "تعذّرت قراءة الصادر اليوم:" },
  none: { en: "Nothing to show yet. It appears after the next sync.", ar: "لا شيء للعرض بعد. يظهر بعد المزامنة القادمة." },
  on: { en: "On", ar: "يعمل" },
  off: { en: "Off", ar: "متوقف" },
  unknown: { en: "Not known", ar: "غير معروف" },
  needsPerson: { en: "Needs a person", ar: "يحتاج شخصًا" },
  sentToday: { en: "Sent today", ar: "أُرسل اليوم" },
  next: { en: "Next", ar: "التالي" },
  nothingSent: { en: "Nothing sent yet today.", ar: "لم يُرسل شيء بعد اليوم." },
  nothingNext: { en: "Nothing is waiting to go out.", ar: "لا شيء ينتظر الإرسال." },
  noName: { en: "—", ar: "—" },
  opener: { en: "First message", ar: "الرسالة الأولى" },
  followup: { en: "Follow-up", ar: "متابعة" },
  failedSend: { en: "Failed", ar: "فشل" },
  bounced: { en: "Bounced", ar: "ارتدّت" },
  showText: { en: "Show the message", ar: "اعرض الرسالة" },
  textLoading: { en: "Loading the message…", ar: "جارٍ تحميل الرسالة…" },
  textMissing: { en: "The text of this message is not available.", ar: "نص هذه الرسالة غير متاح." },
  showAll: { en: "Show all", ar: "اعرض الكل" },
  control: { en: "Switch and details", ar: "المفتاح والتفاصيل" },
  refresh: { en: "Refresh", ar: "تحديث" },
  ready: { en: "ready for a first message", ar: "جاهزة لأول رسالة" },
  channels: { email: { en: "Email", ar: "البريد" }, whatsapp: { en: "WhatsApp", ar: "واتساب" } } as Record<string, Copy>,
} satisfies Record<string, unknown>
