// sales — the strings of the Queue and Jobs tabs' slides and dialogs (the Social Queue pattern), ar + en.
import type { Copy } from "../chat/config.ts"

export const slideCopy = {
  prev: { en: "Previous", ar: "السابق" },
  next: { en: "Next", ar: "التالي" },
  configQueue: { en: "config queue", ar: "ضبط الطابور" },
  configJobs: { en: "config jobs", ar: "ضبط المهام" },
  queue: { en: "Next sends", ar: "الإرسالات القادمة" },
  jobs: { en: "Jobs", ar: "المهام" },
  back: { en: "Back", ar: "رجوع" },
  editMessage: { en: "Edit message", ar: "تعديل الرسالة" },
  cancel: { en: "Cancel", ar: "إلغاء" },
  save: { en: "Save", ar: "حفظ" },
  ok: { en: "OK", ar: "حسنًا" },
  kept: { en: "Approved lists keep the old text", ar: "القوائم المعتمدة تحتفظ بالنص القديم" },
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
