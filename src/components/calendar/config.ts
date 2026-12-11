// calendar — copy (en + ar), the two mailboxes and the week rule. The server and the limits live in
// rust (model.rs); the page never needs them.

export interface Text {
  en: string
  ar: string
}

export type View = "day" | "week" | "month"
export const VIEWS: readonly View[] = ["day", "week", "month"]

/** The company mailboxes by the short id the address carries (`?box=hi`). Keep in step with mail's model.rs. */
export const BOXES = [
  { id: "hi", address: "hi@databayt.org" },
  { id: "sales", address: "sales@databayt.org" },
] as const
export type BoxId = (typeof BOXES)[number]["id"]

/** Which day a week starts on, per language (0 = Sunday … 6 = Saturday). Arabic weeks open on Saturday. */
export const WEEK_START: Record<"en" | "ar", number> = { en: 1, ar: 6 }

/** The hours a day column draws, and how tall an hour is (px). */
export const DAY_START_HOUR = 0
export const DAY_END_HOUR = 24
export const HOUR_PX = 48
/** A slot click makes an event this long (minutes); a day column snaps to this step. */
export const SLOT_MINUTES = 30
export const DEFAULT_MINUTES = 60
/** An event shorter than this is drawn this tall, so it can be clicked (minutes). */
export const MIN_DRAW_MINUTES = 20

export const copy = {
  title: { en: "Calendar", ar: "التقويم" },
  day: { en: "Day", ar: "يوم" },
  week: { en: "Week", ar: "أسبوع" },
  month: { en: "Month", ar: "شهر" },
  hi: { en: "General", ar: "عام" },
  sales: { en: "Sales", ar: "المبيعات" },
  today: { en: "Today", ar: "اليوم" },
  boxes: { en: "Mailboxes", ar: "صناديق البريد" },
  previous: { en: "Previous", ar: "السابق" },
  next: { en: "Next", ar: "التالي" },
  allDay: { en: "All day", ar: "طوال اليوم" },
  loading: { en: "Loading…", ar: "جارٍ التحميل…" },
  nothing: { en: "Nothing scheduled.", ar: "لا شيء مجدول." },
  more: { en: "more", ar: "أخرى" },
  openInApp: { en: "The calendar opens in the Kun app.", ar: "يُفتح التقويم في تطبيق كن." },
  needMail: {
    en: "Connect this mailbox in Messages first. The calendar uses the same login.",
    ar: "اربط هذا البريد في الرسائل أولاً. يستخدم التقويم تسجيل الدخول نفسه.",
  },
  openMessages: { en: "Open Messages", ar: "افتح الرسائل" },
  newEvent: { en: "New event", ar: "حدث جديد" },
  editEvent: { en: "Edit event", ar: "تعديل الحدث" },
  eventDetails: { en: "Event", ar: "الحدث" },
  titleLabel: { en: "Title", ar: "العنوان" },
  noTitle: { en: "(no title)", ar: "(بلا عنوان)" },
  starts: { en: "Starts", ar: "يبدأ" },
  ends: { en: "Ends", ar: "ينتهي" },
  allDayLabel: { en: "All day", ar: "طوال اليوم" },
  location: { en: "Location", ar: "المكان" },
  description: { en: "Notes", ar: "ملاحظات" },
  guests: { en: "Guests", ar: "المدعوون" },
  guestsHint: { en: "Addresses, separated by commas. The server emails the invitations.", ar: "عناوين مفصولة بفواصل. يرسل الخادم الدعوات بالبريد." },
  organizer: { en: "Organizer", ar: "المنظّم" },
  meetingSwitch: { en: "Kun meeting", ar: "اجتماع كن" },
  joinMeeting: { en: "Join the meeting", ar: "انضم إلى الاجتماع" },
  newNote: { en: "New note", ar: "ملاحظة جديدة" },
  notes: { en: "Notes", ar: "الملاحظات" },
  save: { en: "Save", ar: "احفظ" },
  saving: { en: "Saving…", ar: "جارٍ الحفظ…" },
  cancel: { en: "Cancel", ar: "إلغاء" },
  edit: { en: "Edit", ar: "تعديل" },
  delete: { en: "Delete", ar: "احذف" },
  deleting: { en: "Deleting…", ar: "جارٍ الحذف…" },
  confirmDelete: { en: "Delete this event?", ar: "حذف هذا الحدث؟" },
  confirmDeleteSeries: { en: "Delete this whole series?", ar: "حذف السلسلة كلها؟" },
  yes: { en: "Yes, delete", ar: "نعم، احذف" },
  repeats: { en: "Repeats. Changes apply to every occurrence.", ar: "حدث متكرر. تسري التغييرات على كل التكرارات." },
  cancelled: { en: "Cancelled", ar: "ملغى" },
  accept: { en: "Accept", ar: "قبول" },
  tentative: { en: "Maybe", ar: "ربما" },
  decline: { en: "Decline", ar: "رفض" },
  answered: { en: "Your answer", ar: "ردّك" },
  /** Guest statuses. */
  status: {
    none: { en: "No answer", ar: "لم يردّ" },
    accepted: { en: "Accepted", ar: "قَبِل" },
    tentative: { en: "Maybe", ar: "ربما" },
    declined: { en: "Declined", ar: "رفض" },
  } satisfies Record<string, Text>,
  invitation: { en: "Invitation", ar: "دعوة" },
  invitationCancelled: { en: "This invitation was cancelled.", ar: "أُلغيت هذه الدعوة." },
  notInvited: { en: "This mailbox is not on the guest list.", ar: "هذا البريد ليس في قائمة المدعوين." },
  answerSent: { en: "Answer sent.", ar: "أُرسل الرد." },
  agenda: { en: "Today", ar: "اليوم" },
  agendaEmpty: { en: "Nothing on the calendar.", ar: "لا شيء في التقويم." },
  /** Error codes from rust (model.rs CalError) → plain words. */
  errors: {
    bad_password: { en: "The mail server did not accept this mailbox's password. Reconnect it in Messages.", ar: "لم يقبل الخادم كلمة مرور هذا البريد. أعد ربطه في الرسائل." },
    unreachable: { en: "Could not reach the calendar server. Check your connection and try again.", ar: "تعذّر الوصول إلى خادم التقويم. تحقق من الاتصال وحاول مجدداً." },
    not_connected: { en: "This mailbox is not connected on this computer.", ar: "هذا البريد غير مربوط على هذا الجهاز." },
    bad_address: { en: "That address is not one of the company mailboxes.", ar: "هذا العنوان ليس من بريد الشركة." },
    invalid: { en: "Check the title, the times (the end must come after the start) and the guest addresses.", ar: "تحقق من العنوان والوقت (يجب أن ينتهي بعد أن يبدأ) وعناوين المدعوين." },
    not_found: { en: "That event is gone.", ar: "هذا الحدث لم يعد موجوداً." },
    changed: { en: "Someone changed this event meanwhile. Close it and open it again.", ar: "غيّر أحد هذا الحدث في الأثناء. أغلقه وافتحه من جديد." },
    forbidden: { en: "This calendar or event is read-only for you.", ar: "هذا التقويم أو الحدث للقراءة فقط لك." },
    unsupported: { en: "This series has changed occurrences. Edit it in another calendar app.", ar: "لهذه السلسلة تكرارات معدّلة. عدّلها في تطبيق تقويم آخر." },
    store: { en: "This computer's secure store refused the password.", ar: "رفض المخزن الآمن لهذا الجهاز كلمة المرور." },
    failed: { en: "Something went wrong. Try again.", ar: "حدث خطأ. حاول مجدداً." },
  } satisfies Record<string, Text>,
}

export type ErrorCode = keyof typeof copy.errors
