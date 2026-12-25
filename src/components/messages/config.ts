// mail — copy (en + ar) and the mailboxes. The hosts live in rust (model.rs); the page never needs them.

export interface Text {
  en: string
  ar: string
}

/** The company mailboxes. `hi@` is general and support; `sales@` is sales; `hi@sajiyah.com` is Sajiyah's own inbox, shown only to who connects it. Keep in step with model.rs. */
export const MAILBOXES = [
  { address: "hi@databayt.org", role: "general" },
  { address: "sales@databayt.org", role: "sales" },
  { address: "hi@sajiyah.com", role: "sajiyah" },
] as const

export type MailRole = (typeof MAILBOXES)[number]["role"]

/**
 * The slow fallback for the sidebar dot. New mail arrives as the `mail:new` event (rust holds an IMAP IDLE
 * connection per mailbox, or polls every two minutes where a server has no IDLE); this poll only covers
 * a missed event.
 */
export const POLL_MS = 600_000

/** The Tauri event rust emits on new mail: `{ address }`. Keep in step with watch.rs. */
export const NEW_MAIL_EVENT = "mail:new"

/** A list page, as rust returns it. */
export const PAGE_SIZE = 50

export const copy = {
  title: { en: "Messages", ar: "الرسائل" },
  inbox: { en: "Inbox", ar: "الوارد" },
  sent: { en: "Sent", ar: "المرسل" },
  drafts: { en: "Drafts", ar: "المسودات" },
  archive: { en: "Archive", ar: "الأرشيف" },
  junk: { en: "Junk", ar: "المزعج" },
  trash: { en: "Trash", ar: "المحذوفات" },
  search: { en: "Search mail: from: to: subject: has:attachment after:2026-01-01", ar: "ابحث في البريد: from: to: subject: has:attachment after:2026-01-01" },
  clearSearch: { en: "Clear search", ar: "امسح البحث" },
  noResults: { en: "Nothing matches.", ar: "لا شيء يطابق البحث." },
  markUnread: { en: "Mark unread", ar: "علّم غير مقروءة" },
  markRead: { en: "Mark read", ar: "علّم مقروءة" },
  moveTrash: { en: "Move to Trash", ar: "انقل إلى المحذوفات" },
  moveArchive: { en: "Archive", ar: "أرشفة" },
  moveInbox: { en: "Move to Inbox", ar: "انقل إلى الوارد" },
  deleteForever: { en: "Delete forever", ar: "احذف نهائياً" },
  showImages: { en: "Show images", ar: "أظهر الصور" },
  imagesBlocked: { en: "Images from the internet are hidden.", ar: "صور الإنترنت مخفية." },
  download: { en: "Download", ar: "نزّل" },
  savedTo: { en: "Saved to Downloads:", ar: "حُفظ في التنزيلات:" },
  attach: { en: "Attach files", ar: "أرفق ملفات" },
  removeFile: { en: "Remove", ar: "أزل" },
  messagesInThread: { en: "In this conversation", ar: "في هذه المحادثة" },
  hasAttachment: { en: "Has attachments", ar: "فيها مرفقات" },
  newMail: { en: "New mail", ar: "بريد جديد" },
  general: { en: "General", ar: "عام" },
  sales: { en: "Sales", ar: "المبيعات" },
  sajiyah: { en: "Sajiyah", ar: "سجيّة" },
  newMessage: { en: "New message", ar: "رسالة جديدة" },
  back: { en: "Back", ar: "رجوع" },
  reply: { en: "Reply", ar: "ردّ" },
  newNote: { en: "Note on this message", ar: "ملاحظة على هذه الرسالة" },
  linkedNotes: { en: "Notes", ar: "الملاحظات" },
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
  // The three-pane screen: mailbox pane, list, reader toolbar, the office in the sidebar.
  // The list's filters and the "Needs you" group above the rows.
  all: { en: "All", ar: "الكل" },
  mailbox: { en: "Mailbox", ar: "صندوق البريد" },
  fullScreen: { en: "Full screen", ar: "ملء الشاشة" },
  exitFullScreen: { en: "Exit full screen", ar: "إنهاء ملء الشاشة" },
  needsYou: { en: "Needs you", ar: "يحتاجك" },
  chipWaiting: { en: "Waiting on us", ar: "بانتظار ردّنا" },
  chipSprint: { en: "This sprint", ar: "في السبرنت" },
  chipKnown: { en: "Known contact", ar: "جهة معروفة" },
  chipMoney: { en: "Money", ar: "مالي" },
  // Drafts that are sent from here, and the triage labels.
  editDraft: { en: "Edit and send", ar: "حرّر وأرسل" },
  draftGone: { en: "Sent. The draft was removed from Drafts.", ar: "أُرسلت، وأُزيلت المسودة من المسودات." },
  draftKept: { en: "Sent. The draft could not be removed from Drafts: delete it there so it is not sent twice.", ar: "أُرسلت، لكن تعذّرت إزالة المسودة من المسودات: احذفها من هناك كي لا تُرسل مرتين." },
  needsAnswer: { en: "Needs an answer", ar: "تحتاج ردّاً" },
  needsAnswerOnly: { en: "Show only what needs an answer, oldest first", ar: "أظهر ما يحتاج ردّاً فقط، الأقدم أولاً" },
  crmRecord: { en: "Open in the CRM", ar: "افتح في نظام العملاء" },
  draftWaits: { en: "A draft answer waits in Drafts", ar: "مسودة ردّ بانتظارك في المسودات" },
  office: { en: "Office", ar: "المكتب" },
  calendar: { en: "Calendar", ar: "التقويم" },
  notes: { en: "Notes", ar: "الملاحظات" },
  contacts: { en: "Contacts", ar: "جهات الاتصال" },
  meetings: { en: "Meetings", ar: "الاجتماعات" },
  queue: { en: "Queue", ar: "قائمة الإرسال" },
  connectAccounts: { en: "Connect mail accounts", ar: "اربط حسابات البريد" },
  today: { en: "Today", ar: "اليوم" },
  noEventsToday: { en: "No events today", ar: "لا أحداث اليوم" },
  allDay: { en: "All day", ar: "طوال اليوم" },
  join: { en: "Join", ar: "انضم" },
  mailboxes: { en: "Mailboxes", ar: "صناديق البريد" },
  showMailboxes: { en: "Show mailboxes", ar: "أظهر صناديق البريد" },
  hideMailboxes: { en: "Hide mailboxes", ar: "أخفِ صناديق البريد" },
  account: { en: "Account", ar: "الحساب" },
  notConnected: { en: "Not connected", ar: "غير مربوط" },
  replyAll: { en: "Reply all", ar: "ردّ على الجميع" },
  forward: { en: "Forward", ar: "إعادة توجيه" },
  moveJunk: { en: "Move to Junk", ar: "انقل إلى المزعج" },
  moveTo: { en: "Move to…", ar: "انقل إلى…" },
  noMessage: { en: "No message selected", ar: "لم تُحدَّد رسالة" },
  unreadOnly: { en: "Show unread only", ar: "أظهر غير المقروءة فقط" },
  showAll: { en: "Show all", ar: "أظهر الكل" },
  searchShort: { en: "Search", ar: "بحث" },
  countLine: { en: "{n} messages, {u} unread", ar: "{n} رسالة، {u} غير مقروءة" },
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

/**
 * The reader iframe's sandbox. Never `allow-scripts` and never `allow-same-origin`: the message cannot run
 * code or reach the app. The two popup flags only let a clicked link open the page outside the message
 * (no popups, and links in the message do nothing). Change in this one place.
 */
export const READER_SANDBOX = "allow-popups allow-popups-to-escape-sandbox"
