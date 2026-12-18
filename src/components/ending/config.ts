// ending — every string the ending card shows, ar + en.
import type { Copy } from "../chat/config.ts"

export const copy = {
  ending: { en: "How this ended", ar: "كيف انتهى العمل" },
  done: { en: "Done", ar: "تم" },
  proof: { en: "Checked", ar: "الفحوص" },
  open: { en: "Still open", ar: "ما بقي" },
  next: { en: "Next step", ar: "الخطوة التالية" },
  passed: { en: "passed", ar: "نجح" },
  failed: { en: "failed", ar: "لم ينجح" },
  notPushed: { en: "not pushed yet", ar: "لم يُرفع بعد" },
  useNext: { en: "Write it for me", ar: "اكتبها لي" },
  file: { en: "File an issue", ar: "افتح مهمة" },
  reading: { en: "Preparing…", ar: "جارٍ التحضير…" },
  same: { en: "This may be there already:", ar: "قد تكون موجودة من قبل:" },
  title: { en: "Title", ar: "العنوان" },
  repo: { en: "Repo", ar: "المستودع" },
  owner: { en: "Owner", ar: "المسؤول" },
  text: { en: "The issue will say:", ar: "نص المهمة:" },
  public: { en: "It goes to GitHub, where others can read it.", ar: "ستُنشر على GitHub حيث يقرؤها آخرون." },
  send: { en: "File it", ar: "افتحها" },
  sending: { en: "Filing…", ar: "جارٍ الفتح…" },
  undo: { en: "Undo", ar: "تراجع" },
  undoAsk: {
    en: "Put these files back as they were before this turn? What commands or other apps changed stays as it is.",
    ar: "هل أعيد هذه الملفات كما كانت قبل هذا الرد؟ ما غيّرته الأوامر أو التطبيقات الأخرى يبقى كما هو.",
  },
  undoYes: { en: "Put them back", ar: "أعدها" },
  undone: { en: "put back", ar: "أُعيدت" },
  made: { en: "new", ar: "جديد" },
  noDiff: { en: "The lines were not reported for this file.", ar: "لم تُذكر الأسطر المتغيرة لهذا الملف." },
  cancel: { en: "Cancel", ar: "إلغاء" },
  filed: { en: "Filed", ar: "فُتحت" },
  existed: { en: "It was there already", ar: "كانت موجودة من قبل" },
} satisfies Record<string, Copy>

/** `3 files: a.ts, b.ts, c.ts` */
export const filesLine = (count: number, names: string, isAr: boolean): string => {
  const n = new Intl.NumberFormat(isAr ? "ar" : "en").format(count)
  const word = isAr ? (count === 1 ? "ملف" : count === 2 ? "ملفان" : count <= 10 ? "ملفات" : "ملفا") : count === 1 ? "file" : "files"
  const shown = names.split(", ").length
  return `${isAr && count <= 2 ? word : `${n} ${word}`}: ${names}${count > shown ? "…" : ""}`
}

/** `+12 −3` */
export const countsLabel = (added: number, removed: number): string => [added > 0 || removed === 0 ? `+${added}` : "", removed > 0 ? `−${removed}` : ""].filter(Boolean).join(" ")

/** The colour of one line of a diff. */
export const lineTone = (line: string): string =>
  line.startsWith("+") ? "text-emerald-700 dark:text-emerald-400" : line.startsWith("-") ? "text-red-700 dark:text-red-400" : "text-muted-foreground"

/** `databayt/kun#12` from an issue address; any other address as it is. */
export const shortLink = (url: string): string => url.replace(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(?:issues|pull)\/(\d+).*$/, "$1#$2")
