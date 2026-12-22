// gabriel — every string of the plan card, ar + en. Read through `tr(isAr)`.
export const copy = {
  split: { en: "Split into steps", ar: "قسّمها إلى خطوات" },
  planning: { en: "Jibril is planning…", ar: "جبريل يخطّط…" },
  known: { en: "Known", ar: "المعلوم" },
  after: { en: "after", ar: "بعد" },
  needsYes: { en: "needs your yes", ar: "تحتاج موافقتك" },
  opening: { en: "Opening…", ar: "جارٍ الفتح…" },
  cancel: { en: "Cancel", ar: "إلغاء" },
  retry: { en: "Retry", ar: "أعد المحاولة" },
  opened: { en: "Opened", ar: "فُتحت" },
  refresh: { en: "Refresh", ar: "حدّث" },
  refreshing: { en: "Refreshing…", ar: "جارٍ التحديث…" },
  progress: { en: "closed", ar: "مغلقة" },
  blockedBy: { en: "waiting on", ar: "بانتظار" },
  refused: { en: "Jibril could not plan this.", ar: "تعذّر على جبريل تخطيط هذا." },
  state: {
    closed: { en: "closed", ar: "مغلقة" },
    "needs-owner": { en: "needs the owner", ar: "تحتاج المالك" },
    running: { en: "running", ar: "قيد التنفيذ" },
    review: { en: "in review", ar: "قيد المراجعة" },
    blocked: { en: "blocked", ar: "متوقفة" },
    ready: { en: "ready", ar: "جاهزة" },
    failed: { en: "failed", ar: "فشلت" },
    stopped: { en: "stopped", ar: "أُوقفت" },
  },
} as const

export type ChildState = keyof typeof copy.state
