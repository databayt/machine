// docs/stations/token-pool/usage — what the pool served on Abdout's Mac, 11 to 18 Dec 2026, and who used it.
// Measured read-only from OmniRoute's own log (~/.omniroute/storage.sqlite, table call_logs); each session id was matched to
// the folder its transcript lives in. Re-measure with the query below and update the dated lines (databayt/machine#255).
import type { Page } from "../../config.ts"
import { B, S, T } from "../helpers.ts"

/** How one call in the gateway log is put to a caller. */
const WHO = [
  S("start", "One call in the gateway log", "طلب واحد في سجل البوابة"),
  S("ask", "Does it carry a session id?", "هل يحمل معرّف جلسة؟", undefined, undefined, [
    B("no", "لا", [S("end", "A health or provider test", "فحص صحة أو فحص مزوّد")]),
    B("ses_…", "ses_…", [S("end", "opencode, the o lane", "opencode، أي المسار o")]),
    B("any other id", "أي معرّف آخر", [
      S("ask", "Which folder holds its transcript?", "أي مجلد يحمل نصّه؟", undefined, undefined, [
        B("~/.claude-free", "‎~/.claude-free", [S("end", "f, Claude Code on the pool", "f، أي Claude Code على المجمّع")]),
        B("~/.claude-free-lean", "‎~/.claude-free-lean", [S("end", "A free lane job or kun-free-work", "مهمة على المسار المجاني أو kun-free-work")]),
        B("~/.claude", "‎~/.claude", [S("end", "Machine's chat, or a plain claude", "محادثة Machine أو claude عادي")]),
      ]),
    ]),
  ]),
]

export const USAGE: Page = {
  id: "token-pool-usage",
  parent: "token-pool",
  title: T("Usage", "الاستخدام"),
  lead: T(
    "One week on one computer, 11 to 18 Dec 2026: 2,837 answered calls and 68.6 million input tokens, for $0. The home chat used none of it.",
    "أسبوع واحد على حاسوب واحد، من 11 إلى 18 ديسمبر 2026: 2837 طلباً مُجاباً و68.6 مليون رمز مدخل بلا تكلفة. ولم تستخدم المحادثة الرئيسية شيئاً منه.",
  ),
  blocks: [
    { head: T("How a call is put to a caller", "كيف يُنسب الطلب إلى مستدعيه"), flow: WHO },
    {
      head: T("Who used it", "من استخدمه"),
      items: [
        T("opencode (o): 574 calls, 547 answered, 54.0M input tokens. 79% of everything, up to 131 calls in one session.", "opencode (o): 574 طلباً، أُجيب منها 547، و54.0 مليون رمز مدخل. أي 79% من الكل، وحتى 131 طلباً في جلسة واحدة."),
        T("f, Claude Code on the pool (~/.claude-free): 718 calls, 496 answered, 10.7M tokens. One session on 17 Dec made 201 of the failures.", "f، أي Claude Code على المجمّع (‎~/.claude-free): 718 طلباً، أُجيب منها 496، و10.7 مليون رمز. وجلسة واحدة يوم 17 ديسمبر سبّبت 201 من الإخفاقات."),
        T("Free lane jobs (~/.claude-free-lean): 895 calls, 827 answered, 3.8M tokens.", "مهام المسار المجاني (‎~/.claude-free-lean): 895 طلباً، أُجيب منها 827، و3.8 مليون رمز."),
        T("Machine's home chat: 0 calls. The only 2 calls from the default Claude folder were a test probe.", "المحادثة الرئيسية في Machine: صفر طلبات. والطلبان الوحيدان من مجلد Claude الافتراضي كانا فحصاً تجريبياً."),
        T("Health and provider tests, with no session: 1,103 calls and no tokens.", "فحوص الصحة والمزوّدين بلا جلسة: 1103 طلبات ولا رموز."),
      ],
    },
    {
      head: T("Why the home chat used none", "لماذا لم تستخدم المحادثة الرئيسية شيئاً"),
      lines: [
        T("This computer runs Settings → Model on Claude with Fallback on Auto. Claude answered every turn, so no turn fell back, nobody typed /free and no chat was carried to a free lane.", "يعمل هذا الحاسوب على Claude في الإعدادات ← النموذج مع البديل التلقائي. أجاب Claude كل دور، فلم ينتقل أي دور، ولم يكتب أحد ‎/free، ولم تُنقل أي محادثة إلى مسار مجاني."),
      ],
    },
    {
      head: T("Which sources answered", "أي المصادر أجابت"),
      items: [
        T("Calls that carried tokens: Nous 856, NVIDIA 801, Gemini 215.", "الطلبات التي حملت رموزاً: Nous ‏856، وNVIDIA ‏801، وGemini ‏215."),
        T("OpenRouter, Cloudflare and llm7 did no real work. llm7 is a keyless source OmniRoute adds by itself; it appears only in OmniRoute's own provider tests.", "OpenRouter وCloudflare وllm7 لم تؤدِّ عملاً حقيقياً. وllm7 مصدر بلا مفتاح يضيفه OmniRoute بنفسه، ولا يظهر إلا في فحوص المزوّدين الخاصة بـ OmniRoute."),
        T("Gemini is the cap we hit: 106 rate limits and 48 overloads. NVIDIA timed out 87 times.", "Gemini هو السقف الذي نصطدم به: 106 قيود و48 حالة ازدحام. وانتهت مهلة NVIDIA ‏87 مرة."),
        T("Every caller sends the same key, kun-local, so the gateway cannot split use by caller. The split above came from matching session ids to transcripts by hand.", "كل المستدعين يرسلون المفتاح نفسه kun-local، فلا تستطيع البوابة تقسيم الاستخدام حسب المستدعي. والتقسيم أعلاه جاء من مطابقة معرّفات الجلسات بالنصوص يدوياً."),
      ],
    },
    {
      head: T("Measure it again", "قِسه مرة أخرى"),
      items: [
        T("Read only: sqlite3 -readonly ~/.omniroute/storage.sqlite \"select coalesce(combo_name, requested_model), count(*), sum(status<400), sum(tokens_in) from call_logs group by 1\"", "للقراءة فقط: sqlite3 -readonly ~/.omniroute/storage.sqlite \"select coalesce(combo_name, requested_model), count(*), sum(status<400), sum(tokens_in) from call_logs group by 1\""),
        T("A session id that starts with ses_ is opencode. Any other id is Claude Code: find its file under ~/.claude-free, ~/.claude-free-lean or ~/.claude in projects/.", "معرّف الجلسة الذي يبدأ بـ ses_ يعود إلى opencode. وأي معرّف آخر يعود إلى Claude Code: ابحث عن ملفه تحت projects/ في ‎~/.claude-free أو ‎~/.claude-free-lean أو ‎~/.claude."),
        T("lane credit prints what is left today and what free runs bought; lane pool prints every source's status.", "الأمر lane credit يطبع المتبقي اليوم وما أنجزته التشغيلات المجانية، وlane pool يطبع حالة كل مصدر."),
      ],
    },
  ],
}
