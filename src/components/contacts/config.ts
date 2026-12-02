// contacts — copy (en + ar) and the autocomplete's limits. The books, the server and the cache
// live in rust (model.rs); there is no contacts screen, so this is only what the suggestion list
// and the reader's button say.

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
