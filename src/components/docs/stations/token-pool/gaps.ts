// docs/stations/token-pool/gaps — what the week's numbers say to fix, one tracked issue each (databayt/machine#255).
// When an issue is fixed, change its row to "works" and point it at the code that does it.
import type { Page } from "../../config.ts"
import { B, R, S, T } from "../helpers.ts"

const CLOSE = [
  S("start", "A gap on this page", "ثغرة في هذه الصفحة"),
  S("step", "Work its issue, one commit that names it", "اعمل على مشكلتها بالتزام واحد يسمّيها"),
  S("ask", "Does the week's log show it fixed?", "هل يُظهر سجل الأسبوع أنها أُصلحت؟", undefined, undefined, [
    B("yes", "نعم", [S("end", "Change its row to works and point it at the code", "غيّر صفّها إلى «يعمل» ووجّهه إلى الكود")]),
    B("no", "لا", [S("end", "It stays a gap, with the new numbers on the issue", "تبقى ثغرة مع الأرقام الجديدة على المشكلة")]),
  ]),
]

export const GAPS: Page = {
  id: "token-pool-gaps",
  parent: "token-pool",
  title: T("Gaps", "ما يجب إصلاحه"),
  lead: T(
    "Found in the week of 11 to 18 Dec 2026. The first two are the cheapest and give the most: a pool the chat can trust, and use we can count.",
    "وُجدت في أسبوع 11 إلى 18 ديسمبر 2026. الأولان أرخص وأنفع: مجمّع تثق به المحادثة، واستخدام نستطيع عدّه.",
  ),
  blocks: [
    { head: T("How a gap is closed", "كيف تُغلق الثغرة"), flow: CLOSE },
    {
      head: T("Machine", "تطبيق Machine"),
      track: [
        R("A stale gateway down in the ledger keeps the pool out of the chat's first rung for up to 30 minutes, though the gateway is back", "سطر «البوابة متوقفة» القديم في السجل يُبعد المجمّع عن الدرجة الأولى للمحادثة حتى 30 دقيقة مع أن البوابة عادت", "machine#259", "gap"),
        R("One key for every caller: give the chat and Kun's agent their own gateway key so their use can be counted", "مفتاح واحد لكل المستدعين: أعطِ المحادثة ووكيل Kun مفتاحاً خاصاً لعدّ استخدامهما", "machine#256", "gap"),
        R("The chat asks only for code and fast: an image should ask vision, a long transcript should ask long", "المحادثة تطلب code وfast فقط: الصورة يجب أن تطلب vision والنص الطويل long", "machine#257", "gap"),
        R("A session's free route is forgotten when the app quits; Kun's agent assumes 128K for every class member", "مسار الجلسة المجاني يُنسى حين يُغلق التطبيق، ووكيل Kun يفترض 128 ألفاً لكل عضو", "machine#258", "gap"),
      ],
    },
    {
      head: T("kun", "مستودع kun"),
      track: [
        R("The harvest writes gateway down when it lands during a restart: 35 times this week, 12 restarts. Retry before writing it", "الحصاد يكتب «البوابة متوقفة» حين يصادف إعادة تشغيل: 35 مرة هذا الأسبوع و12 إعادة تشغيل. أعِد المحاولة قبل كتابته", "kun#481", "gap"),
        R("f fails 31% of its calls (Gemini limits, NVIDIA timeouts) and Nous refuses the one hour Hermes key 25 times", "f يفشل في 31% من طلباته (قيود Gemini ومهلات NVIDIA) وNous يرفض مفتاح Hermes ذا الساعة الواحدة 25 مرة", "kun#482", "gap"),
        R("19 calls asked the gateway for claude-opus-5 and were refused: free runs outside Machine do not map the opus alias", "19 طلباً سألت البوابة عن claude-opus-5 فرُفضت: التشغيلات المجانية خارج Machine لا توجّه اسم opus", "kun#483", "gap"),
        R("opencode sessions use 79% of the tokens with no budget a session", "جلسات opencode تستهلك 79% من الرموز بلا ميزانية للجلسة", "kun#484", "gap"),
        R("pool.mdx's Join table still lists Mistral and Groq as free sources", "جدول الانضمام في pool.mdx ما زال يذكر Mistral وGroq مصدرين مجانيين", "kun#485", "gap"),
      ],
    },
    {
      head: T("More supply, if we want it", "مصادر أكثر إن أردنا"),
      items: [
        T("OpenRouter's one-time $10 credit: 50 to 1,000 free requests a day. A paid step: decide it first.", "رصيد OpenRouter لمرة واحدة بعشرة دولارات: من 50 إلى 1000 طلب مجاني يومياً. خطوة مدفوعة: قرّرها أولاً."),
        T("Bench the eight new free OpenRouter models the harvest found, and add the ones that pass.", "اختبر نماذج OpenRouter المجانية الثمانية التي وجدها الحصاد، وأضف الناجح منها."),
        T("Each teammate who adds three free keys adds their own caps; caps are per person, not shared.", "كل عضو يضيف ثلاثة مفاتيح مجانية يضيف سقوفه الخاصة، فالسقوف لكل شخص ولا تُشارك."),
      ],
    },
  ],
}
