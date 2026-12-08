// front — does this message look like several jobs? Pure code, English and Arabic, and deliberately keen: a message flagged
// wrongly only costs a wait on a bigger reader (Haiku, or today's path), a missed one means a small model decides a split it
// cannot see (kun#298: the 2B noticed 1 message in 10 that held several jobs).
//
// Three signals, any one is enough:
//   1. the gate: `planWorthy` (two departments score, or wording that hands parts to several people),
//   2. two departments are named (`marketing ... and sales ...`),
//   3. two action verbs (`fix ... then tell ...`), counted anywhere in the message, since a loose text has no grammar to parse.
import { planWorthy } from "../gabriel/pure.ts"

const VERBS_EN = [
  "add", "analyse", "analyze", "answer", "approve", "benchmark", "book", "build", "calculate", "change", "check", "chase", "coach", "collect",
  "compare", "compile", "contact", "convert", "create", "decide", "delete", "deploy", "design", "draft", "draw", "edit", "email", "explain",
  "export", "find", "fix", "generate", "hire", "implement", "import", "invite", "make", "merge", "migrate", "pay", "prepare", "publish", "refactor",
  "remove", "rename", "reply", "schedule", "screenshot", "search", "send", "shoot", "ship", "sort", "summarise", "summarize", "tell", "translate",
  "typecheck", "update", "upload", "verify", "write",
]
// Imperatives, with the common dialect forms of the people who write to this app.
const VERBS_AR = [
  "اكتب", "اعمل", "اعد", "أعد", "اصلح", "أصلح", "اطلب", "ابحث", "ابن", "احسب", "ارسل", "أرسل", "ارفع", "اشرح", "اطبع", "انشر", "انسخ", "جهز", "جهّز", "حدد", "حدّد", "حلل", "حوّل", "حول", "خلي", "راجع", "رتب", "رتّب", "سجل", "سجّل", "صمم", "صمّم",
  "ضيف", "أضف", "اضف", "قارن", "قرر", "قرّر", "لخص", "لخّص", "نسق", "نسّق", "وظف", "وزع", "اختبر", "ترجم", "جمع", "اجمع", "اعرض", "افتح", "احذف", "ابعت", "ابعث", "حضر", "حضّر",
]
const DEPT_EN = ["marketing", "sales", "tech", "technology", "support", "video", "image", "rnd", "business", "engineering", "finance"]
const DEPT_AR = ["التسويق", "المبيعات", "الدعم", "الفيديو", "التقنية", "الأعمال", "الهندسة", "الصور", "التصميم"]

const VERB_SET = new Set([...VERBS_EN, ...VERBS_AR].map((v) => v.toLowerCase()))
const AR = /[؀-ۿ]/

/** Words of a text, lower-cased; Arabic tashkeel and tatweel stripped. */
function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[ً-ْـ]/g, "")
    .split(/[^\p{L}\p{N}']+/u)
    .filter(Boolean)
}

/** How many action verbs the text holds. An Arabic word may carry a leading `و` ("and"): `وجهز` is `جهز`. */
export function verbCount(text: string): number {
  let n = 0
  for (const w of words(text)) {
    if (VERB_SET.has(w) || (w.length > 3 && w.startsWith("و") && VERB_SET.has(w.slice(1)))) n++
  }
  return n
}

/** How many different departments the text names. */
export function deptMentions(text: string): number {
  const found = new Set<string>()
  for (const w of words(text)) {
    const bare = AR.test(w) ? w.replace(/^(?:و|ل|ب)?(?:ال)?/, "ال") : w
    if (DEPT_EN.includes(w)) found.add(w)
    else if (DEPT_AR.includes(bare)) found.add(bare)
  }
  return found.size
}

/** Whether the message looks like it holds several jobs. `scores` are the gate's per-department scores (`Gate.scores`). */
export function severalJobs(text: string, scores?: Record<string, number> | null): boolean {
  const s = text.trim()
  if (!s) return false
  return planWorthy(s, scores ?? null) || deptMentions(s) >= 2 || verbCount(s) >= 2
}
