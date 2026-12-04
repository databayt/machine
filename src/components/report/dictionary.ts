/**
 * Bilingual strings for the report block (en + ar). Override per key with the
 * `strings` prop, or feed your central dictionary through it.
 */

export type ReportLang = "en" | "ar"

export const REPORT_CATEGORY_LABELS = {
  en: {
    visual: "Visual / layout",
    broken: "Broken / not working",
    data: "Wrong data",
    slow: "Slow / performance",
    confusing: "Confusing / UX",
    auth: "Sign in / permissions",
    i18n: "Translation / language",
    other: "Other",
  },
  ar: {
    visual: "مظهر / تخطيط",
    broken: "معطل / لا يعمل",
    data: "بيانات خاطئة",
    slow: "بطيء / أداء",
    confusing: "مربك / تجربة المستخدم",
    auth: "تسجيل الدخول / الصلاحيات",
    i18n: "ترجمة / لغة",
    other: "أخرى",
  },
} as const

export const REPORT_DICTIONARY = {
  en: {
    triggerText: "Report an issue",
    triggerAriaLabel: "Report an issue",
    title: "Report an issue",
    description:
      "Tell us what went wrong on this page. The page address and your browser details are attached automatically.",
    tabNew: "New report",
    tabMine: "My reports",
    categoryLabel: "Category",
    descriptionPlaceholder: "What went wrong on this page?",
    descriptionHint: "{count}/{min} characters",
    minHint: "A few more words — at least {min} characters.",
    readyHint: "Press ⌘↵ / Ctrl+↵ to send.",
    readyHintMobile: "Ready — tap send.",
    addDetails: "Add steps and expected behavior (optional)",
    reproLabel: "Steps to reproduce",
    reproPlaceholder: "1. … 2. … 3. …",
    expectedLabel: "What did you expect?",
    actualLabel: "What actually happened?",
    severityLabel: "How bad is it?",
    severityNone: "Not sure",
    severityLow: "Low — cosmetic",
    severityMedium: "Medium — noticeable",
    severityHigh: "High — blocks me",
    severityCritical: "Critical — data loss / outage",
    attachScreenshot: "Include a screenshot of this page",
    screenshotWorking: "Capturing…",
    screenshotFailed: "Couldn't capture the page. You can still send the report.",
    screenshotAlt: "Screenshot of the page you are reporting",
    removeScreenshot: "Remove screenshot",
    screenshotNote: "Anything visible on the page is included. Remove it if it shows private data.",
    voiceRecord: "Record a voice note",
    voiceStop: "Stop",
    voiceRecording: "Recording… {seconds}s of {max}s",
    voiceReady: "Voice note · {seconds}s",
    voiceRemove: "Remove voice note",
    voiceDenied: "Microphone access was denied.",
    captchaHint: "Reports from signed-in users are processed faster.",
    captchaLink: "Sign in",
    send: "Send report",
    submit: "Submit",
    submitting: "Sending…",
    close: "Close",
    successFiled: "Filed as #{id}. Thank you!",
    successReceived: "Received. Thank you — a person will review it.",
    refLabel: "Reference",
    copyRef: "Copy reference",
    copied: "Copied",
    attachmentFailed: "The attachment couldn't be uploaded, so the report was sent without it.",
    sendAnother: "Send another",
    viewMine: "See my reports",
    errorInvalid: "That report looks too short to send. Add a few more words.",
    errorUnavailable: "We couldn't reach the report service. Nothing was sent — try again in a moment.",
    errorConfig: "Reporting isn't set up correctly on this site. Nothing was sent.",
    errorGeneric: "Something went wrong. Try again.",
    cooldown: "Please wait a moment before sending another report.",
    mineEmpty: "You haven't sent any reports yet.",
    mineSignedOut: "Sign in to see the reports you've sent.",
    mineError: "Couldn't load your reports.",
    mineRefresh: "Refresh",
    mineLoading: "Loading…",
    mineOpenIssue: "Open issue",
    statusOpen: "Open",
    statusTriaged: "Triaged",
    statusInProgress: "In progress",
    statusResolved: "Resolved",
    statusClosedNotPlanned: "Closed — not planned",
  },
  ar: {
    triggerText: "الإبلاغ عن مشكلة",
    triggerAriaLabel: "الإبلاغ عن مشكلة",
    title: "الإبلاغ عن مشكلة",
    description:
      "أخبرنا بما حدث في هذه الصفحة. يُرفق عنوان الصفحة وبيانات المتصفح تلقائياً.",
    tabNew: "بلاغ جديد",
    tabMine: "بلاغاتي",
    categoryLabel: "التصنيف",
    descriptionPlaceholder: "ما الذي حدث في هذه الصفحة؟",
    descriptionHint: "{count}/{min} حرف",
    minHint: "بضع كلمات إضافية — {min} حرفاً على الأقل.",
    readyHint: "اضغط ⌘↵ / Ctrl+↵ للإرسال.",
    readyHintMobile: "جاهز — اضغط إرسال.",
    addDetails: "أضف الخطوات والسلوك المتوقع (اختياري)",
    reproLabel: "خطوات إعادة الإنتاج",
    reproPlaceholder: "1. … 2. … 3. …",
    expectedLabel: "ما الذي توقعت حدوثه؟",
    actualLabel: "ما الذي حدث فعلياً؟",
    severityLabel: "ما مدى خطورتها؟",
    severityNone: "غير متأكد",
    severityLow: "منخفضة — مظهر فقط",
    severityMedium: "متوسطة — ملحوظة",
    severityHigh: "عالية — تعيقني",
    severityCritical: "حرجة — فقدان بيانات / تعطل",
    attachScreenshot: "أرفق لقطة شاشة لهذه الصفحة",
    screenshotWorking: "جارٍ الالتقاط…",
    screenshotFailed: "تعذّر التقاط الصفحة. يمكنك إرسال البلاغ بدونها.",
    screenshotAlt: "لقطة شاشة للصفحة موضوع البلاغ",
    removeScreenshot: "إزالة اللقطة",
    screenshotNote: "تُرفق كل ما يظهر في الصفحة. أزلها إن كانت تعرض بيانات خاصة.",
    voiceRecord: "سجّل ملاحظة صوتية",
    voiceStop: "إيقاف",
    voiceRecording: "جارٍ التسجيل… {seconds} ث من {max} ث",
    voiceReady: "ملاحظة صوتية · {seconds} ث",
    voiceRemove: "إزالة الملاحظة الصوتية",
    voiceDenied: "تم رفض الوصول إلى الميكروفون.",
    captchaHint: "البلاغات من المستخدمين المسجلين تُعالج أسرع.",
    captchaLink: "تسجيل الدخول",
    send: "إرسال البلاغ",
    submit: "إرسال",
    submitting: "جارٍ الإرسال…",
    close: "إغلاق",
    successFiled: "تم تسجيله برقم #{id}. شكراً لك!",
    successReceived: "وصلنا بلاغك. شكراً لك — سيراجعه أحد أفراد الفريق.",
    refLabel: "المرجع",
    copyRef: "نسخ المرجع",
    copied: "تم النسخ",
    attachmentFailed: "تعذّر رفع المرفق، فأُرسل البلاغ بدونه.",
    sendAnother: "إرسال بلاغ آخر",
    viewMine: "عرض بلاغاتي",
    errorInvalid: "البلاغ قصير جداً. أضف بضع كلمات.",
    errorUnavailable: "تعذّر الوصول إلى خدمة البلاغات. لم يُرسل شيء — حاول بعد قليل.",
    errorConfig: "خدمة البلاغات غير مُعدّة بشكل صحيح في هذا الموقع. لم يُرسل شيء.",
    errorGeneric: "حدث خطأ. حاول مرة أخرى.",
    cooldown: "يرجى الانتظار لحظة قبل إرسال بلاغ آخر.",
    mineEmpty: "لم ترسل أي بلاغ بعد.",
    mineSignedOut: "سجّل الدخول لترى البلاغات التي أرسلتها.",
    mineError: "تعذّر تحميل بلاغاتك.",
    mineRefresh: "تحديث",
    mineLoading: "جارٍ التحميل…",
    mineOpenIssue: "فتح المشكلة",
    statusOpen: "مفتوح",
    statusTriaged: "تمت المراجعة",
    statusInProgress: "قيد المعالجة",
    statusResolved: "تم الحل",
    statusClosedNotPlanned: "أُغلق — غير مخطط",
  },
} as const

export type ReportDictKey = keyof (typeof REPORT_DICTIONARY)["en"]

/** Widened to plain strings so a central dictionary can override any key. */
export type ReportDict = Record<ReportDictKey, string>

export function resolveDictionary(
  lang: ReportLang,
  strings?: Partial<ReportDict>
): ReportDict {
  return { ...REPORT_DICTIONARY[lang], ...strings }
}

/** `format("Filed as #{id}", { id: 7 })` */
export function format(
  template: string,
  values: Record<string, string | number>
): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) =>
    k in values ? String(values[k]) : m
  )
}
