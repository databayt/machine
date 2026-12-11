// contacts — copy (en + ar) and the autocomplete's limits. The books, the server and the cache
// live in rust (model.rs); this is what the Contacts screen, the suggestion list and the reader's
// button say.

export interface Text {
  en: string
  ar: string
}

/** How many suggestions the list shows. */
export const SUGGEST_LIMIT = 8
/** Typing stops this long (ms) before the page asks. */
export const SUGGEST_DELAY = 150
/** The shortest piece of a word worth asking about. */
export const SUGGEST_MIN = 1

export const copy = {
  /** The screen (reached from the office breadcrumb). */
  title: { en: "Contacts", ar: "جهات الاتصال" },
  empty: { en: "No contacts yet.", ar: "لا توجد جهات اتصال بعد." },
  noMatch: { en: "No one matches.", ar: "لا أحد يطابق البحث." },
  loading: { en: "Loading…", ar: "جارٍ التحميل…" },
  filter: { en: "Filter by name, email or company", ar: "تصفية بالاسم أو البريد أو الشركة" },
  count: { en: "{n} contacts", ar: "{n} جهة اتصال" },
  countOne: { en: "1 contact", ar: "جهة اتصال واحدة" },
  none: { en: "No contact selected", ar: "لم تُحدد جهة اتصال" },
  back: { en: "Back", ar: "رجوع" },
  phone: { en: "Phone", ar: "الهاتف" },
  company: { en: "Company", ar: "الشركة" },
  mailbox: { en: "Address book", ar: "دفتر العناوين" },
  refresh: { en: "Refresh", ar: "تحديث" },
  newContact: { en: "New contact", ar: "جهة اتصال جديدة" },
  name: { en: "Name", ar: "الاسم" },
  email: { en: "Email", ar: "البريد الإلكتروني" },
  save: { en: "Save", ar: "حفظ" },
  saving: { en: "Saving…", ar: "جارٍ الحفظ…" },
  cancel: { en: "Cancel", ar: "إلغاء" },
  remove: { en: "Remove contact", ar: "إزالة جهة الاتصال" },
  removing: { en: "Removing…", ar: "جارٍ الإزالة…" },
  confirmRemove: { en: "Remove this person from the address book? It is removed for everyone who shares it.", ar: "إزالة هذا الشخص من دفتر العناوين؟ ستُزال عند كل من يشاركه." },
  yes: { en: "Yes, remove", ar: "نعم، أزل" },
  /** The suggestion list's accessible name. */
  suggestions: { en: "Suggested contacts", ar: "جهات الاتصال المقترحة" },
  /** The reader's button. */
  add: { en: "Add to contacts", ar: "أضف إلى جهات الاتصال" },
  adding: { en: "Adding…", ar: "جارٍ الإضافة…" },
  added: { en: "Added to contacts.", ar: "أُضيف إلى جهات الاتصال." },
  /** Error codes from rust (model.rs ConError) → plain words. */
  errors: {
    bad_password: { en: "The mail server did not accept this mailbox's password. Reconnect it in Messages.", ar: "لم يقبل الخادم كلمة مرور هذا البريد. أعد ربطه في الرسائل." },
    unreachable: { en: "Could not reach the contacts server. Check your connection and try again.", ar: "تعذّر الوصول إلى خادم جهات الاتصال. تحقق من الاتصال وحاول مجدداً." },
    not_connected: { en: "This mailbox is not connected on this computer.", ar: "هذا البريد غير مربوط على هذا الجهاز." },
    bad_address: { en: "That address is not one of the company mailboxes.", ar: "هذا العنوان ليس من بريد الشركة." },
    invalid: { en: "That is not an email address.", ar: "هذا ليس عنوان بريد." },
    not_found: { en: "The address book is gone.", ar: "دفتر العناوين لم يعد موجوداً." },
    forbidden: { en: "This mailbox's address books are read-only for you.", ar: "دفاتر عناوين هذا البريد للقراءة فقط لك." },
    failed: { en: "Something went wrong. Try again.", ar: "حدث خطأ. حاول مجدداً." },
  } satisfies Record<string, Text>,
}

export type ErrorCode = keyof typeof copy.errors
