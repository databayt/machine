// mail — copy (en + ar) and the two mailboxes. The hosts live in rust (model.rs); the page never needs them.

export interface Text {
  en: string
  ar: string
}

/** The company mailboxes. `hi@` is general and support; `sales@` is sales. Keep in step with model.rs. */
export const MAILBOXES = [
  { address: "hi@databayt.org", role: "general" },
  { address: "sales@databayt.org", role: "sales" },
] as const

export type MailRole = (typeof MAILBOXES)[number]["role"]

/** How often the sidebar dot asks for unread mail (a cheap STATUS per mailbox). */
export const POLL_MS = 120_000

/** A list page, as rust returns it. */
export const PAGE_SIZE = 50

export const copy = {
  title: { en: "Messages", ar: "الرسائل" },
  inbox: { en: "Inbox", ar: "الوارد" },
  sent: { en: "Sent", ar: "المرسل" },
  general: { en: "General", ar: "عام" },
  sales: { en: "Sales", ar: "المبيعات" },
  newMessage: { en: "New message", ar: "رسالة جديدة" },
  back: { en: "Back", ar: "رجوع" },
  reply: { en: "Reply", ar: "ردّ" },
  to: { en: "To", ar: "إلى" },
  cc: { en: "Cc", ar: "نسخة" },
  from: { en: "From", ar: "من" },
  subject: { en: "Subject", ar: "الموضوع" },
  body: { en: "Message", ar: "الرسالة" },
  send: { en: "Send", ar: "أرسل" },
  sending: { en: "Sending…", ar: "جارٍ الإرسال…" },
  sentOk: { en: "Sent.", ar: "أُرسلت." },
  notFiled: { en: "Sent, but a copy could not be saved to Sent.", ar: "أُرسلت، لكن تعذّر حفظ نسخة في المرسل." },
  discard: { en: "Discard", ar: "تجاهل" },
  loading: { en: "Loading…", ar: "جارٍ التحميل…" },
  empty: { en: "Nothing here yet.", ar: "لا شيء هنا بعد." },
  older: { en: "Older", ar: "الأقدم" },
  newer: { en: "Newer", ar: "الأحدث" },
  noSubject: { en: "(no subject)", ar: "(بلا موضوع)" },
  unknownSender: { en: "Unknown", ar: "غير معروف" },
  attachments: { en: "Attachments", ar: "المرفقات" },
  connectLead: {
    en: "Connect this mailbox with its password. It is checked with the mail server and kept in this computer's secure store.",
    ar: "اربط هذا البريد بكلمة مروره. تُفحص مع خادم البريد وتُحفظ في المخزن الآمن لهذا الجهاز.",
  },
  password: { en: "Password", ar: "كلمة المرور" },
  connect: { en: "Connect", ar: "اربط" },
  connecting: { en: "Connecting…", ar: "جارٍ الربط…" },
  disconnect: { en: "Disconnect", ar: "افصل" },
  openInApp: { en: "Messages open in the Kun app.", ar: "تُفتح الرسائل في تطبيق كن." },
  /** Error codes from rust (model.rs MailError) → plain words. */
  errors: {
    bad_password: { en: "The password was not accepted.", ar: "لم تُقبل كلمة المرور." },
    unreachable: { en: "Could not reach the mail server. Check your connection and try again.", ar: "تعذّر الوصول إلى خادم البريد. تحقق من الاتصال وحاول مجدداً." },
    not_connected: { en: "This mailbox is not connected on this computer.", ar: "هذا البريد غير مربوط على هذا الجهاز." },
    bad_address: { en: "One of the addresses is not valid.", ar: "أحد العناوين غير صالح." },
    too_large: { en: "The message is too large or has too many recipients.", ar: "الرسالة كبيرة جداً أو عدد المستلمين كبير." },
    empty: { en: "Add a recipient and a subject or a message.", ar: "أضف مستلماً، وموضوعاً أو نصاً." },
    rejected: { en: "The mail server refused this message.", ar: "رفض خادم البريد هذه الرسالة." },
    store: { en: "This computer's secure store refused the password.", ar: "رفض المخزن الآمن لهذا الجهاز كلمة المرور." },
    failed: { en: "Something went wrong. Try again.", ar: "حدث خطأ. حاول مجدداً." },
  } satisfies Record<string, Text>,
}

export type ErrorCode = keyof typeof copy.errors
