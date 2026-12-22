// front — the words of the Settings row, pure (node --test src/components/front/row-pure.test.ts). Plain words for people who
// are not technical, in English and Arabic; a Latin name inside Arabic text is isolated so right-to-left order holds.
import type { LocalStatus } from "../ondevice/types.ts"
import type { FrontMode } from "../settings/types.ts"

export const CHOICES: readonly FrontMode[] = ["haiku", "local", "both", "off"]

type Pair = { en: string; ar: string }
const pick = (c: Pair, isAr: boolean) => (isAr ? c.ar : c.en)
/** A Latin word inside Arabic text, isolated. */
const iso = (x: string, isAr: boolean) => (isAr ? `⁨${x}⁩` : x)

export const title: Pair = { en: "Quick read of my first message", ar: "قراءة سريعة لرسالتي الأولى" }

const choiceLabel: Record<FrontMode, Pair> = {
  haiku: { en: "Haiku", ar: "Haiku" },
  local: { en: "This computer", ar: "هذا الجهاز" },
  both: { en: "Both", ar: "الاثنان" },
  off: { en: "Off", ar: "إيقاف" },
}
export const labelOf = (m: FrontMode, isAr: boolean): string => pick(choiceLabel[m], isAr)

const note: Record<FrontMode, Pair> = {
  haiku: {
    en: "A small AI on Kun's server reads a new chat's first message, so simple questions are answered fast.",
    ar: "ذكاء اصطناعي صغير على خادم كُن يقرأ أول رسالة في المحادثة الجديدة فتُجاب الأسئلة البسيطة بسرعة.",
  },
  local: {
    en: "A small AI on this computer reads it. Your message never leaves this computer for this step.",
    ar: "ذكاء اصطناعي صغير على هذا الجهاز يقرؤها. رسالتك لا تغادر هذا الجهاز في هذه الخطوة.",
  },
  both: {
    en: "This computer reads it first. Kun's server helps when this computer is unsure, or when the message asks for several jobs.",
    ar: "يقرؤها هذا الجهاز أولا. ويساعد خادم كُن عندما لا يكون متأكدا، أو عندما تطلب الرسالة عدة مهام.",
  },
  off: { en: "Every message goes straight to Claude.", ar: "تذهب كل رسالة مباشرة إلى Claude." },
}
export const noteOf = (m: FrontMode, isAr: boolean): string => pick(note[m], isAr)

/** The chat door's switch (machine#311), under the choice: shown only while a new chat's words may go to Haiku. */
export const doorLabel: Pair = { en: "Talk it over first", ar: "ناقش الطلب أولا" }
export const doorNote: Pair = {
  en: "A new chat answers at once and asks up to three short questions before the work starts.",
  ar: "ترد المحادثة الجديدة فورا وتسأل ثلاثة أسئلة قصيرة على الأكثر قبل بدء العمل.",
}
export const doorShown = (m: FrontMode): boolean => m === "haiku" || m === "both"

/** The model's size as people say it. */
export const SIZE: Pair = { en: "about 1.6 GB", ar: "نحو ١٫٦ جيجابايت" }

export type Action = "download" | "pause" | "resume" | "remove" | "again"

export interface Shown {
  /** One plain line about the download, or null when there is nothing to say. */
  line: string | null
  /** The buttons, in order. */
  actions: Action[]
  /** The progress to draw (0-100), or null. */
  percent: number | null
}

const failure: Record<string, Pair> = {
  network: { en: "The connection dropped. Resume to continue where it stopped.", ar: "انقطع الاتصال. اضغط متابعة لإكمال التنزيل من حيث توقف." },
  disk_full: { en: "There is not enough free space on this computer.", ar: "لا توجد مساحة كافية على هذا الجهاز." },
  checksum: { en: "The file arrived damaged and was deleted. Download again.", ar: "وصل الملف تالفا وتم حذفه. نزّله مرة أخرى." },
  occupied: { en: "A different file with the model's name is already on this computer. It was left alone.", ar: "يوجد على هذا الجهاز ملف مختلف بنفس اسم النموذج. تُرك كما هو." },
  unpack: { en: "The download could not be opened safely and was not used.", ar: "تعذّر فتح التنزيل بأمان فلم يُستخدم." },
  does_not_run: { en: "It did not start on this computer.", ar: "لم يعمل على هذا الجهاز." },
  disk: { en: "The files could not be saved on this computer.", ar: "تعذّر حفظ الملفات على هذا الجهاز." },
  no_home: { en: "This computer's home folder could not be found.", ar: "تعذّر العثور على مجلد المستخدم في هذا الجهاز." },
}

/** The one line while the 2B downloads (it also downloads by itself, so the person is told why). */
const downloadingLine: Pair = {
  en: "Downloading the 2B (1.6 GB) so the chat still works when Haiku can't be reached",
  ar: `جارٍ تنزيل ${iso("2B", true)} (١٫٦ جيجابايت) لتبقى المحادثة تعمل حتى عندما لا يمكن الوصول إلى ${iso("Haiku", true)}`,
}

const num = (n: number, isAr: boolean) => (isAr ? n.toLocaleString("ar-EG") : String(n))

/** What the row shows under the choices when the 2B can be used (every choice but Off). `status` null: the app cannot say. */
export function shownFor(mode: FrontMode, status: LocalStatus | null, isAr: boolean): Shown {
  if (mode === "off") return { line: null, actions: [], percent: null }
  if (!status) return { line: null, actions: [], percent: null }
  const fallbacks: Record<"haiku" | "both" | "local", Pair> = {
    haiku: { en: "It is used only when Haiku cannot be reached.", ar: `يُستخدم فقط عندما لا يمكن الوصول إلى ${iso("Haiku", true)}.` },
    both: { en: "Until then, Haiku reads your messages.", ar: `إلى ذلك الحين يقرأ ${iso("Haiku", true)} رسائلك.` },
    local: { en: "Until then, your messages go straight on, and never to Haiku.", ar: `إلى ذلك الحين تذهب رسائلك مباشرة، ولا تذهب إلى ${iso("Haiku", true)}.` },
  }
  const fallback = fallbacks[mode]
  const progress = `${num(status.percent, isAr)}٪`.replace("٪", isAr ? "٪" : "%")
  const withSize = (c: Pair) => `${pick(c, isAr)} ${pick(fallback, isAr)}`
  switch (status.state) {
    case "unsupported":
      return { line: withSize({ en: "This computer's system cannot run it.", ar: "نظام هذا الجهاز لا يستطيع تشغيله." }), actions: [], percent: null }
    case "none":
      return { line: withSize({ en: `Not downloaded (${pick(SIZE, false)}).`, ar: `لم يُنزَّل (${pick(SIZE, true)}).` }), actions: ["download"], percent: null }
    case "downloading":
      return { line: `${pick(downloadingLine, isAr)} (${progress})`, actions: ["pause"], percent: status.percent }
    case "paused":
      return { line: `${pick({ en: "Paused", ar: "متوقف مؤقتا" }, isAr)} ${progress}`, actions: ["resume", "remove"], percent: status.percent }
    case "preparing":
      return { line: pick({ en: "Getting it ready on this computer…", ar: "جارٍ تجهيزه على هذا الجهاز…" }, isAr), actions: [], percent: 100 }
    case "ready":
      return {
        line: pick({ en: "Ready on this computer.", ar: "جاهز على هذا الجهاز." }, isAr) + (mode === "haiku" ? ` ${pick(fallback, isAr)}` : "") + (status.fit_ms ? ` ${pick({ en: `About ${Math.round(status.fit_ms / 1000)} seconds a message.`, ar: `نحو ${num(Math.round(status.fit_ms / 1000), true)} ثانية للرسالة.` }, isAr)}` : ""),
        actions: ["remove"],
        percent: null,
      }
    case "slow": {
      const memory = status.reason === "memory"
      const why: Pair = memory
        ? { en: "This computer does not have enough free memory for it.", ar: "لا تتوفر في هذا الجهاز ذاكرة كافية لتشغيله." }
        : { en: "This computer is too slow for it.", ar: "هذا الجهاز بطيء جدا لتشغيله." }
      return { line: withSize(why), actions: ["again", "remove"], percent: null }
    }
    case "failed": {
      const f = failure[status.reason ?? ""] ?? { en: "Something went wrong.", ar: "حدث خطأ ما." }
      return { line: pick(f, isAr), actions: status.reason === "occupied" || status.reason === "no_home" ? ["remove"] : ["resume", "remove"], percent: status.percent > 0 ? status.percent : null }
    }
  }
}

export const buttonLabel: Record<Action, Pair> = {
  download: { en: "Download", ar: "تنزيل" },
  pause: { en: "Pause", ar: "إيقاف مؤقت" },
  resume: { en: "Resume", ar: "متابعة" },
  remove: { en: "Remove", ar: "حذف" },
  again: { en: "Check again", ar: "تحقق مرة أخرى" },
}
