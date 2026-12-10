// setup — the words and the pure parts of "Sign in" on the seat cards (the call itself is brainstorm's `webSignin`).
type Copy = { en: string; ar: string }

export const signinCopy = {
  signIn: { en: "Sign in", ar: "سجّل الدخول" } as Copy,
  signInAll: { en: "Sign in all", ar: "سجّل الكل" } as Copy,
  working: { en: "Signing in…", ar: "جارٍ تسجيل الدخول…" } as Copy,
  signedIn: { en: "Signed in", ar: "تم تسجيل الدخول" } as Copy,
}

const byHand = (why: Copy): Copy => ({ en: `Sign in by hand: ${why.en}`, ar: `سجّل يدويًا: ${why.ar}` })

const reasons: Record<string, Copy> = {
  "no-keychain": { en: "no login in this Keychain", ar: "لا يوجد دخول في سلسلة المفاتيح" },
  "no-email": { en: "the Keychain entry has no email", ar: "إدخال سلسلة المفاتيح بلا بريد" },
  restricted: { en: "Google closed this account", ar: "أغلقت جوجل هذا الحساب" },
  unsupported: { en: "not supported here", ar: "غير مدعوم هنا" },
  captcha: { en: "the site asks for a CAPTCHA", ar: "يطلب الموقع اختبار كابتشا" },
  signup: { en: "the site wants a new account", ar: "يطلب الموقع حسابًا جديدًا" },
  blocked: { en: "only Google or Apple sign-in", ar: "تسجيل الدخول عبر جوجل أو آبل فقط" },
  "no-account": { en: "no account with these emails", ar: "لا حساب بهذين البريدين" },
  "no-code": { en: "the emailed code did not arrive", ar: "لم يصل الرمز بالبريد" },
  rejected: { en: "the site refused the login", ar: "رفض الموقع الدخول" },
  stuck: { en: "the page did not finish", ar: "لم تكتمل الصفحة" },
  "not-signed-in": { en: "the page does not show you signed in", ar: "لا تُظهر الصفحة أنك مسجّل" },
  busy: { en: "the seat is busy", ar: "المقعد مشغول" },
  "no-adapter": { en: "kun has no adapter for it", ar: "لا يوجد محوّل لهذا المقعد في كن" },
  "open-failed": { en: "the seat could not open", ar: "تعذّر فتح المقعد" },
  unknown: { en: "the page is not one Kun knows", ar: "صفحة لا يعرفها كن" },
}

/** The line shown under a seat after `web_signin`. */
export function resultText(result: { ok: boolean; reason: string }, isAr: boolean): string {
  const c = result.ok ? signinCopy.signedIn : byHand(reasons[result.reason] ?? reasons.unknown)
  return isAr ? c.ar : c.en
}

/** The seat id of a `seat.<id>.signin` step; null for any other step. */
export function signinSeat(stepId: string): string | null {
  const m = /^seat\.([a-z0-9]+)\.signin$/.exec(stepId)
  return m ? m[1] : null
}
