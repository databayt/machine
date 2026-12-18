// voice — the read-aloud screen's words and its one rule: which sentence is next. No React, no IPC.

type Copy = { en: string; ar: string }

/** The recording stops by itself here; Rust refuses anything longer than 30 s. */
export const READ_MAX_MS = 28_000

export const READ = {
  title: { en: "Read aloud", ar: "القراءة بصوتك" },
  about: {
    en: "Read each sentence the way you normally talk to Kun. If you would say it differently, change the words first: the text must match what you say.",
    ar: "اقرأ كل جملة كما تكلّم كُن عادةً. وإن كنت ستقولها بطريقة أخرى فغيّر الكلمات أولاً: يجب أن يطابق النص ما تقوله.",
  },
  stays: { en: "The recordings stay on this computer:", ar: "تبقى التسجيلات على هذا الجهاز:" },
  record: { en: "Record", ar: "سجّل" },
  again: { en: "Record again", ar: "سجّل من جديد" },
  stop: { en: "Stop", ar: "أوقف" },
  live: { en: "The microphone is on", ar: "الميكروفون يعمل" },
  listen: { en: "Listen", ar: "استمع" },
  next: { en: "Next", ar: "التالي" },
  back: { en: "Back", ar: "السابق" },
  edit: { en: "Change the words", ar: "غيّر الكلمات" },
  save: { en: "Save", ar: "احفظ" },
  cancel: { en: "Cancel", ar: "إلغاء" },
  recorded: { en: "Recorded", ar: "مُسجَّلة" },
  finish: {
    en: "All recorded. Closing the set keeps it as the test: after that nothing can be recorded again or changed.",
    ar: "اكتمل التسجيل. إغلاق المجموعة يثبّتها اختباراً: بعده لا يُعاد تسجيل شيء ولا يتغيّر.",
  },
  lock: { en: "Close the set", ar: "أغلق المجموعة" },
  locked: { en: "The set is closed. You can still listen.", ar: "المجموعة مغلقة. ما زال الاستماع متاحاً." },
} satisfies Record<string, Copy>

/** The next sentence with no recording after `from`, going round; null when every one is recorded. */
export function nextOpen(lines: readonly { recorded: boolean }[], from: number): number | null {
  for (let step = 1; step <= lines.length; step++) {
    const at = (from + step) % lines.length
    if (!lines[at].recorded) return at
  }
  return null
}

export function doneLine(lines: readonly { recorded: boolean }[], isAr: boolean): string {
  const done = lines.filter((l) => l.recorded).length
  return isAr ? `${done} من ${lines.length}` : `${done} of ${lines.length}`
}
