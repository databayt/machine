// chat — the card for a message that could not run: its words, and which press does what. No React: node tests it.
import type { BlockedWhy } from "../driver/blocked.ts"
import type { BlockedFix } from "../driver/blocked_fix.ts"

type Copy = { en: string; ar: string }

export interface Blocked {
  why: BlockedWhy
  fixes: BlockedFix[]
  seat: string | null
}

export const blockedTitle: Record<BlockedWhy, Copy> = {
  missing: { en: "Claude Code is not on this computer yet", ar: "‏Claude Code غير مثبّت على هذا الجهاز بعد" },
  login: { en: "Sign in to Claude to run this", ar: "سجّل الدخول إلى Claude لتشغيل هذه الرسالة" },
  plan: { en: "This Claude account has no plan", ar: "حساب Claude هذا بلا اشتراك" },
  private: { en: "This work is private, so it runs on your Claude only", ar: "هذا العمل خاص، فلا يعمل إلا على Claude لديك" },
  nofree: { en: "No free model is ready on this computer", ar: "لا يوجد نموذج مجاني جاهز على هذا الجهاز" },
  seat: { en: "This web chat needs a sign-in", ar: "تحتاج هذه المحادثة إلى تسجيل الدخول" },
}

export const fixLabel: Record<BlockedFix, Copy> = {
  install: { en: "Install Claude Code", ar: "ثبّت Claude Code" },
  login: { en: "Sign in", ar: "سجّل الدخول" },
  billing: { en: "See the plans", ar: "اعرض الاشتراكات" },
  free: { en: "Continue on a free model", ar: "تابع على نموذج مجاني" },
  claude: { en: "Run it on Claude now", ar: "شغّلها على Claude الآن" },
  pool: { en: "Set up a free model", ar: "جهّز نموذجًا مجانيًا" },
  seat: { en: "Sign in", ar: "سجّل الدخول" },
}

export const blockedCopy = {
  label: { en: "What is missing", ar: "ما الذي ينقص" },
  held: { en: "Your message is kept. It runs by itself as soon as this is done.", ar: "رسالتك محفوظة، وستعمل تلقائيًا فور الانتهاء." },
  heldHand: { en: "Your message is kept. Send it again when you are ready.", ar: "رسالتك محفوظة. أعد إرسالها عندما تصبح جاهزًا." },
  close: { en: "Close", ar: "إغلاق" },
  again: { en: "Send my message again", ar: "أعد إرسال رسالتي" },
  installing: { en: "Installing…", ar: "جارٍ التثبيت…" },
  terminal: { en: "Finish the install in the window that opened. This card is watching.", ar: "أكمل التثبيت في النافذة التي فُتحت. هذه البطاقة تتابع." },
  installFailed: { en: "The install did not finish. Try again, or open Setup.", ar: "لم يكتمل التثبيت. حاول مجددًا أو افتح الإعداد." },
  browser: { en: "Finish signing in on the page that opened in your browser.", ar: "أكمل تسجيل الدخول في الصفحة التي فُتحت في متصفحك." },
  page: { en: "Open the page again", ar: "افتح الصفحة مجددًا" },
  code: { en: "Paste the code here, if the page shows one", ar: "الصق الرمز هنا إن أظهرته الصفحة" },
  badCode: { en: "That is not the whole code. Copy all of it and paste it again.", ar: "هذا ليس الرمز كاملًا. انسخه كله والصقه مجددًا." },
  loginFailed: { en: "The sign-in did not finish. Try again.", ar: "لم يكتمل تسجيل الدخول. حاول مجددًا." },
  signingIn: { en: "Signing in…", ar: "جارٍ تسجيل الدخول…" },
} satisfies Record<string, Copy>

/** Fixes that end in a check Kun can make itself: the message then goes without another press. */
export const runsItself = (fixes: readonly BlockedFix[]): boolean => fixes[0] === "install" || fixes[0] === "login" || fixes[0] === "seat"

/** A gate that opens once: the held message is sent by whichever path finishes first, and never twice. */
export function once(run: () => void): () => boolean {
  let open = true
  return () => {
    if (!open) return false
    open = false
    run()
    return true
  }
}

/** The install step of Claude Code in this computer's readiness list (`claude.cli`, `win.claude.cli`). */
export const claudeStep = (ids: readonly string[]): string | null => ids.find((id) => id === "claude.cli" || id.endsWith(".claude.cli")) ?? null
