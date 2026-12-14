// delivery — every string the view shows, ar + en.
import type { Copy } from "../chat/config"
import type { FlowKind, MainState } from "./types"

export const REFRESH_MS = 5 * 60_000

export const copy = {
  title: { en: "Delivery", ar: "التسليم" },
  hint: { en: "Whether main is green, and how the last days shipped", ar: "هل الفرع الرئيسي سليم، وكيف جرى التسليم في الأيام الأخيرة" },
  loading: { en: "Loading…", ar: "جارٍ التحميل…" },
  unavailable: { en: "Delivery numbers are not available yet", ar: "أرقام التسليم غير متاحة بعد" },
  none: { en: "No repositories yet.", ar: "لا مستودعات بعد." },
  redCount: { en: "red", ar: "أحمر" },
  last: { en: "Last", ar: "آخر" },
  days: { en: "days", ar: "يوماً" },
  passRate: { en: "Passing", ar: "النجاح" },
  redTime: { en: "Red", ar: "زمن الأحمر" },
  runs: { en: "runs", ar: "تشغيلاً" },
  openRun: { en: "Open the run", ar: "افتح التشغيل" },
  pulls: { en: "Pull requests", ar: "طلبات الدمج" },
  merged: { en: "merged", ar: "مدموجة" },
  open: { en: "open", ar: "مفتوحة" },
  oldest: { en: "oldest", ar: "الأقدم" },
  medianLines: { en: "median lines", ar: "وسيط الأسطر" },
  over400: { en: "over 400 lines", ar: "فوق 400 سطر" },
  toMerge: { en: "open to merge", ar: "من الفتح إلى الدمج" },
  tiers: { en: "Tiers", ar: "الفئات" },
  dora: { en: "Deploys", ar: "النشر" },
  noDeploys: { en: "No deploys recorded yet", ar: "لا عمليات نشر مسجّلة بعد" },
  perWeek: { en: "per week", ar: "في الأسبوع" },
  leadTime: { en: "lead time", ar: "زمن التسليم" },
  changeFail: { en: "failed changes", ar: "تغييرات فاشلة" },
  recovery: { en: "recovery", ar: "زمن التعافي" },
  rework: { en: "rework", ar: "إعادة عمل" },
  viaDeployments: { en: "from deployments", ar: "من عمليات النشر" },
  viaReleases: { en: "from releases", ar: "من الإصدارات" },
  noRun: { en: "no run yet", ar: "لا تشغيل بعد" },
} as const satisfies Record<string, Copy>

export const STATE: Record<MainState, Copy> = {
  green: { en: "main is green", ar: "الفرع الرئيسي سليم" },
  red: { en: "main is red", ar: "الفرع الرئيسي أحمر" },
  running: { en: "main is running", ar: "الفرع الرئيسي قيد التشغيل" },
  none: { en: "no runs on main", ar: "لا تشغيل على الفرع الرئيسي" },
}

export const FLOW: Record<FlowKind, Copy> = {
  "main-only": { en: "commits to main", ar: "إيداع مباشر على main" },
  "pull-request": { en: "pull requests", ar: "طلبات الدمج" },
}

export const TIER: Record<"ship" | "show" | "ask" | "none", Copy> = {
  ship: { en: "ship", ar: "انشر" },
  show: { en: "show", ar: "اعرض" },
  ask: { en: "ask", ar: "اسأل" },
  none: { en: "none", ar: "بلا" },
}
