// notes — copy (en + ar). The folder, the sync and the limits live in rust (store.rs, sync.rs).

export interface Text {
  en: string
  ar: string
}

/** The Tauri event rust emits when a sync pulled, deleted or conflicted: a `SyncReport`. Keep in step with mod.rs. */
export const NOTES_CHANGED_EVENT = "notes:changed"

/** The editor saves this long after the last key (ms). */
export const AUTOSAVE_MS = 800

export const copy = {
  title: { en: "Notes", ar: "الملاحظات" },
  newNote: { en: "New note", ar: "ملاحظة جديدة" },
  untitled: { en: "Untitled", ar: "بلا عنوان" },
  deleteNote: { en: "Delete note", ar: "احذف الملاحظة" },
  confirmDelete: { en: "Delete this note? It is removed for everyone.", ar: "حذف هذه الملاحظة؟ تُحذف عند الجميع." },
  yes: { en: "Yes, delete", ar: "نعم، احذف" },
  cancel: { en: "Cancel", ar: "إلغاء" },
  deleting: { en: "Deleting…", ar: "جارٍ الحذف…" },
  syncNow: { en: "Sync now", ar: "زامن الآن" },
  syncing: { en: "Syncing…", ar: "جارٍ المزامنة…" },
  conflict: { en: "A copy kept because two people edited the same note", ar: "نسخة محفوظة لأن شخصين عدّلا الملاحظة نفسها" },
  empty: { en: "No notes yet.", ar: "لا ملاحظات بعد." },
  loading: { en: "Loading…", ar: "جارٍ التحميل…" },
  placeholder: { en: "Write…", ar: "اكتب…" },
  openInApp: { en: "Notes open in the Kun app.", ar: "تُفتح الملاحظات في تطبيق كن." },
  failed: { en: "Something went wrong. Try again.", ar: "حدث خطأ. حاول مجدداً." },
  noteOne: { en: "1 note", ar: "ملاحظة واحدة" },
  noteTwo: { en: "2 notes", ar: "ملاحظتان" },
  noteFew: { en: "notes", ar: "ملاحظات" },
  noteMany: { en: "notes", ar: "ملاحظة" },
  noNotes: { en: "No notes", ar: "لا ملاحظات" },
  today: { en: "Today", ar: "اليوم" },
  yesterday: { en: "Yesterday", ar: "أمس" },
  prev7: { en: "Previous 7 Days", ar: "آخر ٧ أيام" },
  prev30: { en: "Previous 30 Days", ar: "آخر ٣٠ يوماً" },
  noSelection: { en: "No note selected", ar: "لم تُحدَّد ملاحظة" },
  back: { en: "Back to notes", ar: "العودة إلى الملاحظات" },
  showMailboxes: { en: "Show or hide the mailboxes", ar: "إظهار أو إخفاء الصناديق" },
  linkedNotes: { en: "Notes", ar: "الملاحظات" },
  noteFromMail: { en: "Note on this message", ar: "ملاحظة على هذه الرسالة" },
  noteFromEvent: { en: "Note on this event", ar: "ملاحظة على هذا الحدث" },
}
