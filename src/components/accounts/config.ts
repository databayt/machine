// accounts — every string the screen shows, ar + en.
import type { Copy } from "../chat/config.ts"

export const copy = {
  title: { en: "Accounts", ar: "الحسابات" },
  failed: { en: "Could not read the accounts.", ar: "تعذّرت قراءة الحسابات." },
  none: { en: "No accounts recorded yet.", ar: "لا حسابات مسجّلة بعد." },
  notSetUp: { en: "Not set up yet", ar: "لم تُجهَّز بعد" },
  checking: { en: "Checking the tools on this computer…", ar: "جارٍ فحص الأدوات على هذا الجهاز…" },
  notFound: { en: "That service is not in the catalog.", ar: "هذه الخدمة ليست في الكتالوج." },
  keys: { en: "keys", ar: "مفاتيح" },
  renews: { en: "renews", ar: "يتجدد" },
  free: { en: "free", ar: "مجاني" },
  "free-tier": { en: "free tier", ar: "باقة مجانية" },
  paid: { en: "paid", ar: "مدفوع" },
  // states
  ok: { en: "Ready", ar: "جاهز" },
  missing: { en: "Keys missing", ar: "مفاتيح ناقصة" },
  expiring: { en: "Expiring", ar: "ينتهي قريباً" },
  unrecorded: { en: "Not recorded", ar: "غير مسجّل" },
  unknown: { en: "Unknown", ar: "غير معروف" },
  // detail
  forWhom: { en: "For", ar: "لـ" },
  person: { en: "Person", ar: "شخص" },
  org: { en: "Organisation", ar: "المؤسسة" },
  brand: { en: "Brand", ar: "علامة" },
  you: { en: "Your turn", ar: "دورك" },
  owner: { en: "Owner's turn", ar: "دور المالك" },
  noPlan: { en: "No plan for this owner.", ar: "لا خطة لهذا المالك." },
  setUp: { en: "Set up with agent", ar: "جهّزه بالوكيل" },
  working: { en: "The agent is working…", ar: "الوكيل يعمل…" },
  agentDone: { en: "The agent stopped. Anything waiting on you is above.", ar: "توقف الوكيل. ما ينتظرك مذكور أعلاه." },
  // first run
  formHint: {
    en: "Who the accounts belong to. Saved on this Mac only; never put a key here.",
    ar: "لمن تعود الحسابات. تُحفظ على هذا الجهاز فقط، ولا تضع هنا أي مفتاح.",
  },
  orgName: { en: "Organisation name", ar: "اسم المؤسسة" },
  domain: { en: "Domain", ar: "النطاق" },
  name: { en: "Your name", ar: "اسمك" },
  handle: { en: "Your handle", ar: "معرّفك" },
  email: { en: "Your email", ar: "بريدك" },
  save: { en: "Save", ar: "احفظ" },
  saving: { en: "Saving…", ar: "جارٍ الحفظ…" },
} satisfies Record<string, Copy>

/** The categories in the order the screen lists them; any other follows, then `other`. */
export const CATEGORIES = ["mail", "code", "cloud", "db", "ai", "payments", "crm", "comms", "social", "business", "store", "design"] as const

export const categoryCopy: Record<string, Copy> = {
  mail: { en: "Mail", ar: "البريد" },
  code: { en: "Code", ar: "الشيفرة" },
  cloud: { en: "Cloud", ar: "السحابة" },
  db: { en: "Databases", ar: "قواعد البيانات" },
  ai: { en: "AI", ar: "الذكاء الاصطناعي" },
  payments: { en: "Payments", ar: "المدفوعات" },
  crm: { en: "CRM", ar: "إدارة العملاء" },
  comms: { en: "Messaging", ar: "المراسلة" },
  social: { en: "Social", ar: "التواصل الاجتماعي" },
  business: { en: "Business", ar: "الأعمال" },
  store: { en: "Stores", ar: "المتاجر" },
  design: { en: "Design", ar: "التصميم" },
  other: { en: "Other", ar: "أخرى" },
}
