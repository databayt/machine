// long — every string of "Go long" on the plan card, ar + en. Nothing here says where a run executes.
export const copy = {
  goLong: { en: "Go long", ar: "شغّل طويلاً" },
  confirm: {
    en: "This files a child issue and works through it on this computer by itself. Start?",
    ar: "سيُنشأ بلاغ فرعي ويعمل عليه هذا الحاسوب وحده خطوة بخطوة. أنبدأ؟",
  },
  start: { en: "Start", ar: "ابدأ" },
  cancel: { en: "Cancel", ar: "إلغاء" },
  starting: { en: "Starting…", ar: "جارٍ البدء…" },
  stop: { en: "Stop", ar: "أوقف" },
  resume: { en: "Resume", ar: "تابع" },
  working: { en: "Working…", ar: "جارٍ العمل…" },
  running: { en: "Running", ar: "يعمل" },
  paused: { en: "Paused", ar: "متوقف مؤقتاً" },
  stopped: { en: "Stopped", ar: "متوقف" },
  finished: { en: "Finished", ar: "انتهى" },
  failed: { en: "Could not go long.", ar: "تعذّر التشغيل الطويل." },
  runLabel: { en: "Long run", ar: "التشغيل الطويل" },
} as const
