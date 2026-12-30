// signin — every string of the sign-in table in Settings → Agents, ar + en. Brand names are written as they are
// (dir="auto" in the page); a fact with no step on this computer is a dash, never words.
import type { AgentId } from "./pure.ts"

export const copy = {
  label: { en: "Sign-ins", ar: "تسجيلات الدخول" },
  agent: { en: "Agent", ar: "الوكيل" },
  installed: { en: "Installed", ar: "مثبّت" },
  signedIn: { en: "Signed in", ar: "مسجّل الدخول" },
  compiled: { en: "Config compiled", ar: "الإعداد مُجمَّع" },
  checked: { en: "Last checked", ar: "آخر فحص" },
  yes: { en: "Yes", ar: "نعم" },
  no: { en: "No", ar: "لا" },
  notChecked: { en: "Not checked", ar: "لم يُفحص" },
  noState: { en: "Not checked yet", ar: "لم يُفحص بعد" },
  fix: { en: "Set up", ar: "الإعداد" },
  seats: { en: "Web seats", ar: "مقاعد الويب" },
  check: { en: "Check", ar: "افحص" },
  checking: { en: "Checking…", ar: "جارٍ الفحص…" },
  notOpen: { en: "Not open", ar: "غير مفتوح" },
  needsLogin: { en: "Needs sign-in", ar: "يحتاج تسجيل دخول" },
  limit: { en: "Limit reached", ar: "بلغ الحد" },
  noAdapter: { en: "No adapter", ar: "لا محوّل" },
  seatsMissing: {
    en: "This copy of kun has no web seats: update it.",
    ar: "نسخة كُن هذه بلا مقاعد ويب: حدّثها.",
  },
} as const

/** The agents' names; the free lane is the only one that is a word, the rest are brands. */
export const agentNames: Record<AgentId, { en: string; ar: string }> = {
  claude: { en: "Claude Code", ar: "Claude Code" },
  codex: { en: "Codex", ar: "Codex" },
  opencode: { en: "opencode", ar: "opencode" },
  hermes: { en: "Hermes", ar: "Hermes" },
  antigravity: { en: "Antigravity", ar: "Antigravity" },
  free: { en: "Free lane", ar: "المسار المجاني" },
}

/** The Model page's ladder strip: the order a run moves through when Claude is not available. */
export const ladder = {
  label: { en: "When Claude is not available", ar: "حين لا يتوفر Claude" },
  claude: { en: "Claude (your sign-in)", ar: "Claude (تسجيل دخولك)" },
  pool: { en: "the pool", ar: "المجمّع" },
  nous: { en: "Nous", ar: "Nous" },
  seat: { en: "a web seat", ar: "مقعد ويب" },
  ready: { en: "ready", ar: "جاهز" },
  notReady: { en: "not ready", ar: "غير جاهز" },
  private: { en: "Private work stops at Claude.", ar: "العمل الخاص يتوقف عند Claude." },
} as const

/** "Sign in everything" (all.tsx). */
export const allCopy = {
  button: { en: "Sign in everything", ar: "سجّل الدخول في كل شيء" },
  hint: { en: "Code agents, chat seats and accounts. Kun stops only where a person must act.", ar: "وكلاء البرمجة ومقاعد المحادثة والحسابات. يتوقف كُن فقط حيث يلزم شخص." },
  checking: { en: "Checking what is signed out…", ar: "جارٍ فحص ما ليس مسجّلاً…" },
  allDone: { en: "Everything is signed in.", ar: "كل شيء مسجّل الدخول." },
  left: { en: "{n} left for you", ar: "بقي لك {n}" },
  waiting: { en: "Next", ar: "التالي" },
  working: { en: "Signing in…", ar: "جارٍ تسجيل الدخول…" },
  done: { en: "Signed in", ar: "تم تسجيل الدخول" },
  failed: { en: "It did not go through", ar: "لم يكتمل" },
  skipped: { en: "Skipped", ar: "تم تخطيه" },
  timeout: { en: "The page waited too long", ar: "انتظرت الصفحة طويلاً" },
  skip: { en: "Skip this one", ar: "تخطَّ هذا" },
  stop: { en: "Stop", ar: "إيقاف" },
  open: { en: "Open", ar: "افتح" },
} as const
