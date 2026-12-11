// chat — the strings of the message queue.
import type { Copy } from "./config";

export const queueCopy = {
  queued: { en: "Queued", ar: "في الانتظار" },
  sendNow: { en: "Send now (stops the current turn)", ar: "أرسل الآن (يوقف الرد الحالي)" },
  edit: { en: "Edit", ar: "تعديل" },
  remove: { en: "Remove", ar: "إزالة" },
  paused: { en: "Queue paused", ar: "الطابور متوقف" },
  resume: { en: "Resume", ar: "تابع" },
  queue: { en: "Queue this message", ar: "ضعها في الطابور" },
} satisfies Record<string, Copy>
