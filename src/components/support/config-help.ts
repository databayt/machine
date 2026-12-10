// support — the strings of the department's other subs (channels, knowledge, reports), ar + en.
import type { Copy } from "../chat/config.ts"

/** The page title of each view the other subs add (the `/support?view=` page; the gear's tab is the name inside the panel). */
export const helpTitles = {
  whatsapp: { en: "WhatsApp", ar: "واتساب" },
  chatbot: { en: "Chatbot", ar: "الشات بوت" },
  doors: { en: "Report & help", ar: "البلاغ والمساعدة" },
  health: { en: "Health", ar: "الصحة" },
  guides: { en: "Guides", ar: "الأدلة" },
  videos: { en: "Videos", ar: "الفيديوهات" },
  gaps: { en: "Gaps", ar: "الفجوات" },
  reports: { en: "Open reports", ar: "البلاغات المفتوحة" },
  accepted: { en: "Accepted", ar: "المقبولة" },
  fixing: { en: "Fixing", ar: "قيد الإصلاح" },
} satisfies Record<string, Copy>

export const helpCopy = {
  // doors
  doors: {
    whatsapp: { en: "WhatsApp", ar: "واتساب" },
    chatbot: { en: "Chatbot", ar: "الشات بوت" },
    report: { en: "Report", ar: "البلاغ" },
    help: { en: "Help center", ar: "مركز المساعدة" },
  } satisfies Record<string, Copy>,
  doorWorking: { en: "Working", ar: "يعمل" },
  doorFailing: { en: "Not working", ar: "لا يعمل" },
  doorUnknown: { en: "Not known", ar: "غير معروف" },
  reasons: {
    "no-access": { en: "Kun needs Full Disk Access", ar: "يحتاج كُن إلى الوصول الكامل للقرص" },
    missing: { en: "WhatsApp Desktop is not on this computer", ar: "واتساب لسطح المكتب غير موجود على هذا الجهاز" },
    error: { en: "The last read failed", ar: "فشلت آخر قراءة" },
    http: { en: "The inbox did not answer", ar: "لم يردّ صندوق الوارد" },
    off: { en: "Reading is switched off", ar: "القراءة متوقفة" },
    "not-wired": { en: "Not connected yet", ar: "غير موصول بعد" },
    unknown: { en: "Nothing written yet", ar: "لم يُكتب شيء بعد" },
  } satisfies Record<string, Copy>,
  lastDay: { en: "in the last day", ar: "في آخر يوم" },
  lastAt: { en: "Last", ar: "آخر رسالة" },
  noMessages: { en: "No messages yet.", ar: "لا رسائل بعد." },
  noText: { en: "(no text)", ar: "(بلا نص)" },
  // guides and videos
  noGuides: { en: "No guides found. The hogwarts folder is not on this computer.", ar: "لم يُعثر على أدلة. مجلد هوغورتس غير موجود على هذا الجهاز." },
  noVideos: { en: "No videos found.", ar: "لم يُعثر على فيديوهات." },
  withVideo: { en: "Has a video", ar: "فيه فيديو" },
  noVideo: { en: "No video", ar: "بلا فيديو" },
  play: { en: "Play", ar: "شغّل" },
  inGuides: { en: "In", ar: "في" },
  inNoGuide: { en: "Not in a guide", ar: "ليس في أي دليل" },
  // gaps
  noGaps: { en: "No question is waiting for an answer.", ar: "لا سؤال بانتظار إجابة." },
  saveAnswer: { en: "Save an answer", ar: "احفظ إجابة" },
  // reports
  noReports: { en: "No open reports.", ar: "لا بلاغات مفتوحة." },
  noAccepted: { en: "No accepted reports.", ar: "لا بلاغات مقبولة." },
  noFixing: { en: "Nothing is being fixed.", ar: "لا شيء قيد الإصلاح." },
  take: { en: "Take", ar: "اقبل" },
  reject: { en: "Reject", ar: "ارفض" },
  fix: { en: "Fix", ar: "أصلح" },
  openReport: { en: "Open on GitHub", ar: "افتح على GitHub" },
  lanes: {
    accepted: { en: "accepted", ar: "مقبول" },
    verified: { en: "verified", ar: "موثّق" },
    team: { en: "team", ar: "الفريق" },
    "needs-human": { en: "needs a person", ar: "يحتاج قراراً" },
    "low-confidence": { en: "low confidence", ar: "ثقة منخفضة" },
    legacy: { en: "report", ar: "بلاغ" },
  } satisfies Record<string, Copy>,
  // what a row starts in the chat
  sentenceTake: { en: "Take report {ref}", ar: "اقبل البلاغ {ref}" },
  sentenceReject: { en: "Reject report {ref}", ar: "ارفض البلاغ {ref}" },
  sentenceFix: { en: "Fix report {ref}", ar: "أصلح البلاغ {ref}" },
  sentenceRecord: { en: "Record an answer for case {ref}", ar: "سجّل إجابة للحالة {ref}" },
} satisfies Record<string, Copy | Record<string, Copy>>
