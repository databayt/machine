// sales — every string the Sales place shows, ar + en.
import type { Copy } from "../chat/config.ts"

export const copy = {
  title: { en: "Sales", ar: "المبيعات" },
  loading: { en: "Loading…", ar: "جارٍ التحميل…" },
  failed: { en: "Could not read the sales state.", ar: "تعذّرت قراءة حالة المبيعات." },
  // the views (sidebar children)
  today: { en: "Today", ar: "اليوم" },
  wave: { en: "Wave", ar: "الموجة" },
  funnel: { en: "Funnel", ar: "القمع" },
  templates: { en: "Templates", ar: "القوالب" },
  pipeline: { en: "Pipeline", ar: "المسار" },
  // today
  noToday: { en: "Nothing to do today.", ar: "لا شيء اليوم." },
  openWhatsapp: { en: "Open WhatsApp", ar: "افتح واتساب" },
  logTouch: { en: "Log touch", ar: "سجّل تواصلاً" },
  markPaid: { en: "Mark paid", ar: "تم الدفع" },
  soon: { en: "Not wired yet (databayt/machine#20)", ar: "غير موصول بعد (databayt/machine#20)" },
  kinds: {
    reply: { en: "Reply", ar: "ردّ" },
    stall: { en: "Stalled", ar: "متوقف" },
    payment: { en: "Payment", ar: "دفعة" },
    warm: { en: "Warm", ar: "دافئ" },
  } satisfies Record<string, Copy>,
  asOf: { en: "As of", ar: "حتى" },
  // wave
  noWave: { en: "No wave is waiting for approval.", ar: "لا موجة بانتظار الاعتماد." },
  approve: { en: "Approve", ar: "اعتمد" },
  approving: { en: "Approving…", ar: "جارٍ الاعتماد…" },
  approvedBy: { en: "Approved by", ar: "اعتمدها" },
  schools: { en: "schools", ar: "مدرسة" },
  message: { en: "Message", ar: "الرسالة" },
  noPreview: { en: "The message text was not found.", ar: "لم يُعثر على نص الرسالة." },
  // funnel
  noNumbers: { en: "No numbers yet — run crm:funnel-metrics", ar: "لا أرقام بعد — شغّل crm:funnel-metrics" },
  quoted: { en: "Quoted", ar: "المعروض" },
  collected: { en: "Collected", ar: "المحصَّل" },
  pipelineCash: { en: "Pipeline", ar: "في المسار" },
  bottleneck: { en: "Bottleneck", ar: "العنق" },
  velocity: { en: "Velocity", ar: "السرعة" },
  days: { en: "days", ar: "يوم" },
  sar: { en: "SAR", ar: "ر.س" },
  noSample: { en: "no sample", ar: "بلا عيّنة" },
  // templates
  id: { en: "Variant", ar: "النسخة" },
  lane: { en: "Lane", ar: "المسار" },
  active: { en: "Active", ar: "فعّالة" },
  sent: { en: "Sent", ar: "أُرسلت" },
  rate: { en: "Reply rate", ar: "نسبة الرد" },
  yes: { en: "yes", ar: "نعم" },
  no: { en: "no", ar: "لا" },
  // pipeline
  noPipeline: { en: "No open companies.", ar: "لا شركات مفتوحة." },
  crmFailed: { en: "Could not reach the CRM.", ar: "تعذّر الوصول إلى النظام." },
} as const
