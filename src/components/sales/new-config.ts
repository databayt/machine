// sales — the strings of Sales > New today, ar + en.
import type { Copy } from "../chat/config.ts"

export const newCopy = {
  loading: { en: "Loading…", ar: "جارٍ التحميل…" },
  failed: { en: "Could not read the new leads:", ar: "تعذّرت قراءة العملاء الجدد:" },
  none: { en: "Nothing to show yet.", ar: "لا شيء للعرض بعد." },
  days: { en: "Period", ar: "المدة" },
  day1: { en: "Today", ar: "اليوم" },
  day7: { en: "7 days", ar: "7 أيام" },
  day14: { en: "14 days", ar: "14 يومًا" },
  nothingToday: { en: "Nothing new today", ar: "لا جديد اليوم" },
  nothingDays: { en: "Nothing new in these days", ar: "لا جديد في هذه الأيام" },
  reachable: { en: "can be reached", ar: "يمكن الوصول إليهم" },
  total: { en: "new", ar: "جديد" },
  capped: { en: "Only the newest are listed.", ar: "الأحدث فقط في القائمة." },
  brandFailed: { en: "Could not read this brand:", ar: "تعذّرت قراءة هذه العلامة:" },
  showAll: { en: "Show all", ar: "اعرض الكل" },
  jobs: { en: "Jobs that find leads", ar: "مهام البحث عن العملاء" },
  ranAgo: { en: "ran", ar: "آخر تشغيل" },
  neverRan: { en: "Has not run yet", ar: "لم تعمل بعد" },
  runAsk: { en: "Run it now?", ar: "تشغّلها الآن؟" },
  runAskText: { en: "It will run once, now.", ar: "ستعمل مرة واحدة الآن." },
  brands: { hogwarts: { en: "Hogwarts", ar: "هوغورتس" }, mkan: { en: "Mkan", ar: "مكان" }, databayt: { en: "Databayt", ar: "داتابايت" }, kun: { en: "Kun", ar: "كُن" } } as Record<string, Copy>,
} satisfies Record<string, unknown>
