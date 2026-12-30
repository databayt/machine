import type { Copy } from "../chat/config"

export const copy = {
  loading: { en: "Reading the books…", ar: "جارٍ قراءة الكتب…" },
  failed: { en: "The books could not be read.", ar: "تعذّرت قراءة الكتب." },
  retry: { en: "Try again", ar: "أعد المحاولة" },
  remote: { en: "Read only: the books are on the main computer.", ar: "للاطلاع فقط: الكتب على الجهاز الرئيسي." },
  nothing: { en: "Nothing waits for a person.", ar: "لا شيء ينتظر أحداً." },
  back: { en: "All books", ar: "كل الكتب" },
  grade: { en: "Grade", ar: "الصف" },
  finished: { en: "Finished", ar: "مكتمل" },
  next: { en: "Next", ar: "التالي" },
  isFirst: { en: "first in line", ar: "في المقدمة" },
  pages: { en: "pages", ar: "صفحة" },
  lessons: { en: "lessons", ar: "درساً" },
  packs: { en: "lesson packs", ar: "حزمة درس" },
  agreement: { en: "Two readings agree", ar: "تطابق القراءتين" },
  unreadable: { en: "pages with unreadable print, marked in the text", ar: "صفحات فيها طباعة غير مقروءة، معلّمة في النص" },
  run: { en: "Run next step", ar: "شغّل الخطوة التالية" },
  started: { en: "Started. It runs in the background and reports on GitHub.", ar: "بدأت. تعمل في الخلفية وتكتب النتيجة على GitHub." },
  first: { en: "Do it first", ar: "ابدأ به" },
  later: { en: "Back in line", ar: "أعده إلى الدور" },
  pause: { en: "Pause", ar: "أوقف مؤقتاً" },
  resume: { en: "Resume", ar: "استأنف" },
  paused: { en: "The nightly run is paused", ar: "التشغيل الليلي متوقف" },
  running: { en: "Working on a book now", ar: "يعمل الآن على كتاب" },
  nightly: { en: "Runs every night at", ar: "يعمل كل ليلة عند" },
  open: { en: "Compare on moalimee.com:", ar: "قارن مع moalimee.com:" },
  confirmed: { en: "The one the exam guide names", ar: "الطبعة التي يسمّيها دليل الامتحان" },
  same: { en: "Same book", ar: "الكتاب نفسه" },
  different: { en: "Different book", ar: "كتاب مختلف" },
  approve: { en: "Publish this chapter's links", ar: "انشر روابط هذا الفصل" },
  approveNone: { en: "None is good enough", ar: "لا يصلح أيٌّ منها" },
  approved: { en: "Approved. Students see the links after the upload, in a few minutes.", ar: "تمت الموافقة. يراها الطلاب بعد الرفع خلال دقائق." },
  noLinks: { en: "Nothing good was found", ar: "لم يوجد ما يصلح" },
  openLink: { en: "Open", ar: "افتح" },
  openPages: { en: "Pages still in question", ar: "صفحات لم تُحسم بعد" },
  badPrint: { en: "Pages where the print cannot be read, marked in the text", ar: "صفحات لا تُقرأ طباعتها، معلّمة في النص" },
  accept: { en: "I looked: publish them marked", ar: "راجعتها: انشرها معلّمة" },
  accepted: { en: "Accepted. The next run publishes the book.", ar: "تم القبول. ينشر التشغيل القادم الكتاب." },
  again: { en: "Try the book again", ar: "جرّب الكتاب مرة أخرى" },
} satisfies Record<string, Copy>

export const stages: Record<string, Copy> = {
  source: { en: "PDF found", ar: "ملف PDF موجود" },
  edition: { en: "Right edition", ar: "الطبعة الصحيحة" },
  outline: { en: "Chapters and lessons", ar: "الفصول والدروس" },
  transcribe: { en: "Text written", ar: "كتابة النص" },
  verify: { en: "Every page checked", ar: "مراجعة كل صفحة" },
  lessons: { en: "Lessons cut", ar: "تقسيم الدروس" },
  study: { en: "Summaries, questions, homework", ar: "ملخصات وأسئلة وواجبات" },
  materials: { en: "Videos and reading", ar: "فيديو وقراءات" },
  live: { en: "Published", ar: "منشور" },
}

export const kinds: Record<string, Copy> = {
  edition: { en: "Another edition is in use", ar: "الطبعة المستعملة مختلفة" },
  pages: { en: "Set aside by the nightly run", ar: "نحّاه التشغيل الليلي" },
  book: { en: "Edition not proven", ar: "الطبعة غير مثبتة" },
  materials: { en: "Links to approve", ar: "روابط تنتظر الموافقة" },
  lesson: { en: "Lessons not found in the text", ar: "دروس لم تُحدَّد في النص" },
}

/** Why a book has no step to run. */
export const whys: Record<string, Copy> = {
  person: { en: "A person has to settle this stage first.", ar: "هذه المرحلة تحتاج إلى شخص أولاً." },
  "study-not-open": { en: "Lesson packs for this subject are not open yet.", ar: "حزم دروس هذه المادة لم تُفتح بعد." },
  approve: { en: "Every lesson was searched. The links wait for your approval.", ar: "اكتمل البحث لكل الدروس، والروابط تنتظر موافقتك." },
  "next-tick": { en: "The next nightly run publishes it.", ar: "ينشره التشغيل الليلي القادم." },
}
