// tasks — every string the work-order submit shows, ar + en (kun's inline-copy way, kept in one place).
export interface Copy {
  en: string
  ar: string
}

export const copy = {
  submit: { en: "Submit", ar: "سلّم العمل" },
  submitAsk: {
    en: "Write one line about the work in the box, then press Submit.",
    ar: "اكتب سطراً عن العمل في الصندوق ثم اضغط سلّم العمل.",
  },
  submitPick: { en: "Choose the files to submit", ar: "اختر الملفات لتسليمها" },
  submitDone: { en: "Submitted. It is waiting for review.", ar: "تم التسليم. بانتظار المراجعة." },
  receiptPending: {
    en: "Files are uploaded. The receipt is pending and will be retried.",
    ar: "رُفعت الملفات. الإيصال معلّق وستُعاد محاولته.",
  },
  receiptRefused: { en: "The receipt was not accepted", ar: "لم يُقبل الإيصال" },
  receiptRetry: { en: "Retry", ar: "أعد المحاولة" },
  receiptDiscard: { en: "Discard", ar: "تجاهل" },
} satisfies Record<string, Copy>

/** The Issues view (issues-view.tsx). */
export const issuesCopy = {
  loading: { en: "Loading…", ar: "جارٍ التحميل…" },
  none: { en: "No open issues.", ar: "لا توجد مسائل مفتوحة." },
  noneFilter: { en: "Nothing here.", ar: "لا شيء هنا." },
  ghMissing: { en: "GitHub is not available on this computer.", ar: "GitHub غير متاح على هذا الجهاز." },
  ghSignedOut: { en: "GitHub is signed out. Sign in with gh to see the issues.", ar: "تم تسجيل الخروج من GitHub. سجّل الدخول عبر gh لعرض المسائل." },
  ghFailed: { en: "Could not read the issues from GitHub.", ar: "تعذّرت قراءة المسائل من GitHub." },
  filterAll: { en: "All", ar: "الكل" },
  filterMine: { en: "Mine", ar: "مسائلي" },
  filterFree: { en: "Free", ar: "غير مسندة" },
  free: { en: "free", ar: "غير مسندة" },
  you: { en: "You", ar: "أنت" },
  updated: { en: "updated", ar: "حُدّثت" },
  take: { en: "Take", ar: "خذها" },
  continueIssue: { en: "Continue", ar: "تابع" },
  more: { en: "More", ar: "المزيد" },
  openGithub: { en: "Open on GitHub", ar: "افتح على GitHub" },
  assign: { en: "Assign", ar: "أسند" },
  reply: { en: "Reply", ar: "ردّ" },
  showAll: { en: "Show all", ar: "اعرض الكل" },
  send: { en: "Send", ar: "أرسل" },
  cancel: { en: "Cancel", ar: "إلغاء" },
  replyHint: { en: "Write a comment…", ar: "اكتب تعليقاً…" },
  assignTo: { en: "Assign to", ar: "أسند إلى" },
  noAssignees: { en: "Nobody to assign.", ar: "لا أحد للإسناد." },
} satisfies Record<string, Copy>
