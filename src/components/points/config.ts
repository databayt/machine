// points — every string the view shows, ar + en.
export const copy = {
  title: { en: "Points", ar: "النقاط" },
  sprint: { en: "This sprint", ar: "هذه الدورة" },
  month: { en: "This month", ar: "هذا الشهر" },
  all: { en: "All time", ar: "الإجمالي" },
  person: { en: "Name", ar: "الاسم" },
  loading: { en: "Loading…", ar: "جارٍ التحميل…" },
  failed: { en: "Could not read the points.", ar: "تعذّرت قراءة النقاط." },
  none: { en: "No one has points yet.", ar: "لا نقاط لأحد بعد." },
  shareNote: { en: "A point is a share of the month's money, never a fixed price.", ar: "النقطة حصة من مال الشهر، وليست سعراً ثابتاً." },
  countNote: {
    en: "A task counts when its issue carries a rate and a named person closes it as completed.",
    ar: "تُحتسب المهمة حين تحمل نقاطها قبل البدء ويغلقها شخص مسمّى على أنها مكتملة.",
  },
} as const
