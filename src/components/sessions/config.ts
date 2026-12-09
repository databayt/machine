// sessions — the page's words, its storage keys, and the class strings its buttons share.
import type { DayGroup } from "./group"
import type { View } from "./resume-pure"

export const UNBLOCKED_KEY = "kun.sessions.unblocked"

export const COPY = {
  title: { en: "Sessions", ar: "الجلسات" },
  empty: { en: "No sessions yet. Start one from the home screen.", ar: "لا جلسات بعد. ابدأ واحدة من الشاشة الرئيسية." },
  untitled: { en: "New chat", ar: "محادثة جديدة" },
  remove: { en: "Delete", ar: "حذف" },
  sure: { en: "Delete this session?", ar: "حذف هذه الجلسة؟" },
  yes: { en: "Delete", ar: "احذف" },
  no: { en: "Keep", ar: "أبقِ" },
  terminal: { en: "From the terminal", ar: "من الطرفية" },
  resume: { en: "Resume", ar: "استئناف" },
  rename: { en: "Rename", ar: "إعادة تسمية" },
  view: { en: "Group by", ar: "تجميع حسب" },
  views: {
    block: { en: "Block", ar: "الكتلة" },
    department: { en: "Department", ar: "القسم" },
    day: { en: "Day", ar: "اليوم" },
  } satisfies Record<View, { en: string; ar: string }>,
  noRepo: { en: "No repository", ar: "بلا مستودع" },
  search: { en: "Search sessions", ar: "ابحث في الجلسات" },
  noMatch: { en: "No session matches.", ar: "لا جلسة مطابقة." },
  clear: { en: "Clear", ar: "مسح" },
  department: { en: "Department", ar: "القسم" },
  sub: { en: "Sub-department", ar: "القسم الفرعي" },
  repository: { en: "Repository", ar: "المستودع" },
  block: { en: "Block", ar: "الكتلة" },
  allDepartments: { en: "All departments", ar: "كل الأقسام" },
  allSubs: { en: "All sub-departments", ar: "كل الأقسام الفرعية" },
  allRepos: { en: "All repositories", ar: "كل المستودعات" },
  allBlocks: { en: "All blocks", ar: "كل الكتل" },
  wholeRepo: { en: "All", ar: "الكل" },
  resumeAll: { en: "Resume all", ar: "استئناف الكل" },
  resumeAsk: { en: "Resume {n} sessions in the background?", ar: "استئناف {n} جلسات في الخلفية؟" },
  cancel: { en: "Cancel", ar: "إلغاء" },
  stopAll: { en: "Stop", ar: "إيقاف" },
  running: { en: "Running", ar: "قيد التشغيل" },
  queued: { en: "Waiting", ar: "في الانتظار" },
  done: { en: "Done", ar: "تم" },
  failed: { en: "Failed", ar: "فشل" },
  groups: {
    today: { en: "Today", ar: "اليوم" },
    yesterday: { en: "Yesterday", ar: "أمس" },
    week: { en: "Previous 7 days", ar: "آخر ٧ أيام" },
    older: { en: "Older", ar: "أقدم" },
  } satisfies Record<DayGroup, { en: string; ar: string }>,
}

export type Copy = { en: string; ar: string }
export type RunState = { state: "queued" | "running" | "done" | "failed"; error?: string }

export const CONCURRENCY = 2
export const pill = "rounded-full px-3 py-1 text-sm font-medium"
export const VIEW_KEY = "kun.sessions.view"
export const FILTER_KEY = "kun.sessions.filter"

export const quiet = "text-muted-foreground hover:text-foreground rounded-full px-2 py-1 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring"
