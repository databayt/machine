// chat — the strings of a usage limit: the line in the conversation, its two actions, and the usage bar.
import type { Copy } from "./config"

export const limitCopy = {
  reached: { en: "Limit reached", ar: "بلغت حد الاستخدام" },
  resetsAt: { en: "resets at {time}", ar: "يتجدد {time}" },
  resetsWhen: { en: "resets {when}", ar: "يتجدد {when}" },
  resume: { en: "Resume at reset", ar: "تابع عند التجدد" },
  armed: { en: "Continues by itself at {time}", ar: "تتابع تلقائياً {time}" },
  cancel: { en: "Cancel", ar: "إلغاء" },
  carry: { en: "Continue on another lane", ar: "تابع على مسار آخر" },
  carrying: { en: "Carrying the chat over…", ar: "أنقل المحادثة…" },
  carryFailed: { en: "Could not carry it over: {why}", ar: "تعذّر النقل: {why}" },
  continueText: { en: "Continue where you left off.", ar: "تابع من حيث توقفت." },
  laneA: { en: "Antigravity", ar: "Antigravity" },
  laneO: { en: "opencode", ar: "opencode" },
  laneF: { en: "Free", ar: "المجاني" },
  barFive: { en: "5 h", ar: "٥ س" },
  barContext: { en: "Chat memory", ar: "ذاكرة المحادثة" },
  barWeek: { en: "Week", ar: "الأسبوع" },
  barResets: { en: "resets {time}", ar: "يتجدد {time}" },
} satisfies Record<string, Copy>
