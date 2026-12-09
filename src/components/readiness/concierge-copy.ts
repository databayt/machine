// readiness — the words on the "Your turn" card, and the one helper that fills their {n} slots.
// Pure data: concierge.tsx and page-box.tsx read it.

export const words = {
  title: { en: "Your turn", ar: "دورك" },
  later: { en: "Later", ar: "لاحقاً" },
  laterCount: { en: "{n} for later", ar: "{n} لاحقاً" },
  again: { en: "Show again", ar: "أظهرها" },
  of: { en: "{i} of {n}", ar: "{i} من {n}" },
  next: { en: "Next page", ar: "الصفحة التالية" },
  close: { en: "Close the page", ar: "أغلق الصفحة" },
  yourTurn: { en: "Your turn on the page", ar: "دورك في الصفحة" },
  waiting: { en: "Waiting for the page...", ar: "بانتظار الصفحة..." },
  opening: { en: "Opening...", ar: "جارٍ الفتح..." },
  noPage: { en: "This page can't open here yet; showing the usual way.", ar: "لا تفتح هذه الصفحة هنا بعد؛ نعرض الطريقة المعتادة." },
  failed: { en: "It did not work", ar: "لم ينجح" },
  copyText: { en: "Copy text", ar: "انسخ النص" },
  copied: { en: "Copied — paste into the seat's settings, then Save", ar: "نُسخ النص — الصقه في إعدادات المقعد ثم احفظ" },
  copyFailed: { en: "Could not copy the text yet.", ar: "تعذّر نسخ النص الآن." },
}
export const fill = (t: { en: string; ar: string }, isAr: boolean, vars: Record<string, number>) =>
  Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, String(v)), isAr ? t.ar : t.en)
