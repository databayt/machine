// memory — every string the company-brain screens and the chat's proposal card show, ar + en.
import type { Copy } from "../chat/config.ts"

export const copy = {
  title: { en: "Brain", ar: "الذاكرة" },
  loading: { en: "Loading…", ar: "جارٍ التحميل…" },
  failed: { en: "Could not read the proposals.", ar: "تعذّرت قراءة المقترحات." },
  empty: { en: "No proposals yet.", ar: "لا مقترحات بعد." },
  notFound: { en: "That proposal is not in the list.", ar: "هذا المقترح ليس في القائمة." },
  proposal: { en: "Proposal", ar: "مقترح" },
  by: { en: "by", ar: "من" },
  accept: { en: "Accept", ar: "اقبل" },
  reject: { en: "Reject", ar: "ارفض" },
  working: { en: "Working…", ar: "جارٍ التنفيذ…" },
  reason: { en: "Reason (optional)", ar: "السبب (اختياري)" },
  decidedBy: { en: "Decided by", ar: "قرّر" },
  reasonLabel: { en: "Reason", ar: "السبب" },
  statuses: {
    pending: { en: "Pending", ar: "بانتظار القرار" },
    accepted: { en: "Accepted", ar: "مقبول" },
    rejected: { en: "Rejected", ar: "مرفوض" },
    applied: { en: "Applied", ar: "مُطبَّق" },
  } as Record<string, Copy>,
  types: {
    user: { en: "Person", ar: "شخص" },
    feedback: { en: "Feedback", ar: "ملاحظة" },
    project: { en: "Project", ar: "مشروع" },
    reference: { en: "Reference", ar: "مرجع" },
  } as Record<string, Copy>,
  openInApp: { en: "The brain opens in the Kun app.", ar: "تُفتح الذاكرة في تطبيق كن." },
  // the card under a chat answer
  remember: { en: "Remember this?", ar: "تذكّر هذا؟" },
  public: { en: "This becomes public on GitHub.", ar: "يصبح عاماً على GitHub." },
  propose: { en: "Propose", ar: "اقترح" },
  dismiss: { en: "Dismiss", ar: "تجاهل" },
  proposing: { en: "Sending…", ar: "جارٍ الإرسال…" },
  proposed: { en: "Proposed. The people who decide will see it.", ar: "أُرسل المقترح. سيراه من يقرّر." },
}
