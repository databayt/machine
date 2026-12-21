// sales — the email clock's reasons in Arabic (hogwarts src/lib/funnel/{clock,email-clock,out-today}.ts words them in English). A reason
// this file does not know is shown as it came. No DOM (node --test src/components/sales/out-why.test.ts).

const WHOLE: Record<string, string> = {
  "the funnel is paused on this Mac": "الإرسال موقوف على جهاز ماك المرسِل",
  "the loop settings could not be read": "تعذّرت قراءة إعدادات الإرسال",
  "WhatsApp is switched off for hogwarts in the loop settings": "واتساب متوقف في إعدادات الإرسال",
  "email is switched off for hogwarts in the loop settings": "البريد متوقف في إعدادات الإرسال",
  "the gap since the last email": "فاصل زمني بعد آخر رسالة",
  "replies have not been read in the last 2 hours": "لم تُقرأ الردود في آخر ساعتين",
  "WhatsApp is closed for first messages": "واتساب مغلق أمام الرسائل الأولى",
  "the line is paused": "الخط موقوف",
}

const PARTS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^daily cap reached \((\d+)\/(\d+)\)$/, (m) => `اكتمل الحد اليومي (${m[1]} من ${m[2]})`],
  [/^quiet hours \((\S+?)–(\S+) (\S+)\)$/, (m) => `ساعات الهدوء (من ${m[1]} إلى ${m[2]})`],
  [/^(.+): look before more go out$/, () => "توقف الإرسال: راجع النتائج قبل المتابعة"],
  [/^.+ is done: pausing/, () => "انتهت الدفعة: توقف قصير قبل التالية"],
]

/** The clock's reason in the reader's language. */
export function whyWords(why: string, isAr: boolean): string {
  if (!isAr) return why
  if (WHOLE[why]) return WHOLE[why]
  for (const [re, say] of PARTS) {
    const m = why.match(re)
    if (m) return say(m)
  }
  return why
}
