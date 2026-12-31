// sales — the strings of the Queue and Jobs tabs' slides and dialogs (the Social Queue pattern), ar + en.
import type { Copy } from "../chat/config.ts"

export const slideCopy = {
  prev: { en: "Previous", ar: "السابق" },
  next: { en: "Next", ar: "التالي" },
  configQueue: { en: "config queue", ar: "ضبط الطابور" },
  configJobs: { en: "config jobs", ar: "ضبط المهام" },
  queue: { en: "Next sends", ar: "الإرسالات القادمة" },
  /** A lane that is a board, not a list of sends. */
  records: { en: "Queue", ar: "الطابور" },
  jobs: { en: "Jobs", ar: "المهام" },
  back: { en: "Back", ar: "رجوع" },
  loopNumbers: { en: "Loop numbers", ar: "أرقام الحلقة" },
  school: { en: "School", ar: "المدرسة" },
  job: { en: "Job", ar: "المهمة" },
  approved: { en: "Approved", ar: "معتمدة" },
  state: { en: "State", ar: "الحالة" },
  lastRun: { en: "Last run", ar: "آخر تشغيل" },
  nextRun: { en: "Next run", ar: "التشغيل القادم" },
  schedule: { en: "Schedule", ar: "الجدول" },
  loop: { en: "Loop", ar: "الدورة" },
} satisfies Record<string, Copy>

/** A job's state in words (the Jobs page's states). */
export const jobStates: Record<string, Copy> = {
  ok: { en: "Fine", ar: "سليمة" },
  warn: { en: "Warning", ar: "تحذير" },
  red: { en: "Failing", ar: "متعطلة" },
  stale: { en: "Late", ar: "متأخرة" },
  running: { en: "Running", ar: "تعمل الآن" },
  paused: { en: "Paused", ar: "موقوفة" },
  unknown: { en: "Unknown", ar: "غير معروفة" },
}

/** The one line a person adds to one school's first message. */
export const openingCopy = {
  label: { en: "Add a line", ar: "أضف سطرًا" },
  hint: { en: "One sentence for this school", ar: "جملة واحدة لهذه المدرسة" },
  save: { en: "Save", ar: "حفظ" },
  clear: { en: "Clear", ar: "مسح" },
  by: { en: "Written by", ar: "كتبه" },
  locked: { en: "Locked: the first message has left.", ar: "مقفل: الرسالة الأولى أُرسلت." },
  loading: { en: "Loading…", ar: "جارٍ التحميل…" },
  unavailable: { en: "Adding a line is not available yet.", ar: "إضافة سطر غير متاحة بعد." },
  failed: { en: "Could not reach the school's line:", ar: "تعذّر الوصول إلى سطر المدرسة:" },
} satisfies Record<string, Copy>

/** Why a line is refused (the codes of opening-pure's `lineProblem`). */
export const lineProblems = {
  lines: { en: "One line only.", ar: "سطر واحد فقط." },
  long: { en: "Over 160 characters.", ar: "أكثر من 160 حرفًا." },
  link: { en: "No links.", ar: "بلا روابط." },
  blank: { en: "No { } blanks.", ar: "بلا أقواس { }." },
  price: { en: "No prices.", ar: "بلا أسعار." },
} satisfies Record<string, Copy>
