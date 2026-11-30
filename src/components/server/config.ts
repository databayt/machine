// server — every string the Server mode section shows, ar + en. The status sentence is built from the pieces below
// by pure.ts; {n} and {m} are numbers, put in by the builder.
export const copy = {
  title: { en: "Server mode", ar: "وضع الخادم" },
  hint: {
    en: "This computer keeps working with the screen dark.",
    ar: "يواصل هذا الحاسوب عمله والشاشة مظلمة.",
  },
  darkAfter: { en: "Screen goes dark after", ar: "تُظلم الشاشة بعد" },
  minShort: { en: "min", ar: "د" },
  note: { en: "Lock-screen note", ar: "رسالة على شاشة القفل" },
  takeTasks: { en: "Take tasks while the screen is dark", ar: "استلام المهام والشاشة مظلمة" },
  takeTasksHint: {
    en: "Tasks addressed to this computer run by themselves, without asking.",
    ar: "المهام الموجّهة إلى هذا الحاسوب تعمل من تلقاء نفسها دون سؤال.",
  },
  runnerOld: {
    en: "This copy of kun is older: update it to use this switch.",
    ar: "نسخة كُن هذه أقدم: حدّثها لتستعمل هذا المفتاح.",
  },
  waiting: {
    en: "Waiting for the system's password prompt…",
    ar: "بانتظار نافذة كلمة المرور من النظام…",
  },
  unsupported: {
    en: "Server mode is not available on this computer yet.",
    ar: "وضع الخادم غير متاح على هذا الحاسوب بعد.",
  },
  unreadable: {
    en: "Could not read this computer's state.",
    ar: "تعذّرت قراءة حالة هذا الحاسوب.",
  },
  // The one status line.
  line: {
    off: {
      en: "Server mode is off. The screen follows this computer's own settings.",
      ar: "وضع الخادم متوقف. تتبع الشاشة إعدادات هذا الحاسوب نفسها.",
    },
    dark: { en: "Screen goes dark after {n}", ar: "تُظلم الشاشة بعد {n}" },
    darkMains: { en: "Screen goes dark after {n} on mains", ar: "تُظلم الشاشة بعد {n} على الكهرباء" },
    darkBoth: {
      en: "Screen goes dark after {n} on mains, {m} on battery",
      ar: "تُظلم الشاشة بعد {n} على الكهرباء، و{m} على البطارية",
    },
    darkBattery: { en: "Screen goes dark after {n} on battery", ar: "تُظلم الشاشة بعد {n} على البطارية" },
    awake: { en: "stays awake", ar: "يبقى مستيقظاً" },
    notAwake: { en: "nothing keeps this computer awake yet", ar: "لا شيء يُبقي هذا الحاسوب مستيقظاً بعد" },
    saved: { en: "your own settings are saved for undo", ar: "إعداداتك محفوظة للتراجع" },
    notSaved: { en: "undo goes back to the usual defaults", ar: "التراجع يعيد الإعدادات المعتادة" },
    message: { en: "lock-screen note is on", ar: "رسالة القفل مفعّلة" },
  },
  // Unit words. Arabic counts by number: one, two, 3–10, then singular.
  unit: {
    one: { en: "1 minute", ar: "دقيقة واحدة" },
    two: { en: "2 minutes", ar: "دقيقتين" },
    few: { en: "{n} minutes", ar: "{n} دقائق" },
    many: { en: "{n} minutes", ar: "{n} دقيقة" },
  },
} as const
