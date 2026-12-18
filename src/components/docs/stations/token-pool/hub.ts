// docs/stations/token-pool/hub — the front page: what the pool is, its sources and caps, its classes, and what may run on it.
// Caps and members are kun's (.claude/machine/providers.json and ~/.claude/state/harvest.json), checked 2026-12-18.
import type { Page } from "../../config.ts"
import { C, R, T } from "../helpers.ts"

export const HUB: Page = {
  id: "token-pool",
  parent: "settings-model",
  title: T("Pool", "مجمّع الرموز"),
  heading: T("Token pool", "مجمّع الرموز"),
  lead: T(
    "Free model allowances from several providers, stacked behind one gateway on your computer. Claude does the judging; easy work runs here for $0, and when one source runs dry the next one answers.",
    "حصص نماذج مجانية من عدة مزوّدين، مكدّسة خلف بوابة واحدة على حاسوبك. Claude يحكم، والعمل السهل يجري هنا بلا تكلفة، وحين ينفد مصدر يجيب الذي يليه.",
  ),
  blocks: [
    {
      head: T("The pages", "الصفحات"),
      cards: [
        C("token-pool-chat", "MessagesSquare", "How the home chat reaches the pool", "كيف تصل المحادثة الرئيسية إلى المجمّع"),
        C("token-pool-usage", "ChartColumn", "What it served, and who used it", "ما قدّمه ومن استخدمه"),
        C("token-pool-gaps", "ListChecks", "What to fix next", "ما يجب إصلاحه تالياً"),
      ],
    },
    {
      head: T("What it is", "ما هو"),
      lines: [
        T("OmniRoute runs on 127.0.0.1:20128 on each teammate's computer and holds that person's own free keys.", "يعمل OmniRoute على 127.0.0.1:20128 في حاسوب كل عضو ويحمل مفاتيحه المجانية الخاصة."),
        T("kun decides which sources exist and how they rank. Machine installs it, takes the keys in Settings → Model → Providers and shows its health.", "kun يقرر أي المصادر موجودة وكيف تترتب. وMachine يثبّته ويأخذ المفاتيح من الإعدادات ← النموذج ← المزوّدون ويعرض صحته."),
        T("You ask for a class, not a model. The first healthy member of the class answers; when it is out of quota, rate limited or failing, the next one answers in the same session.", "تطلب فئة لا نموذجاً. يجيب أول عضو سليم في الفئة، وحين تنفد حصته أو يُقيَّد أو يفشل يجيب التالي في الجلسة نفسها."),
        T("Every 30 minutes kun's harvest job writes the ledger, ~/.claude/state/harvest.json: each source's status, use and cost. Machine only reads it.", "كل 30 دقيقة تكتب مهمة الحصاد في kun السجل ~/.claude/state/harvest.json: حالة كل مصدر واستخدامه وتكلفته. وMachine يقرؤه فقط."),
      ],
    },
    {
      head: T("What you can get: the sources and their caps", "ما يمكنك الحصول عليه: المصادر وسقوفها"),
      items: [
        T("Nous: one free model today, Solar Mini 4.5. It served the most calls this week.", "Nous: نموذج مجاني واحد اليوم هو Solar Mini 4.5. وقد قدّم أكثر الطلبات هذا الأسبوع."),
        T("NVIDIA: about 40 requests a minute, no daily cap. Nemotron 3 Ultra and Super VL.", "NVIDIA: نحو 40 طلباً في الدقيقة بلا سقف يومي. Nemotron 3 Ultra وSuper VL."),
        T("Gemini (AI Studio free tier): Gemini Flash, text only. Its daily quota is the cap we actually hit.", "Gemini (الطبقة المجانية في AI Studio): Gemini Flash نصاً فقط. وحصته اليومية هي السقف الذي نصطدم به فعلاً."),
        T("OpenRouter: free models only, 50 requests a day. A one-time $10 credit raises it to 1,000 a day.", "OpenRouter: النماذج المجانية فقط، 50 طلباً في اليوم. ورصيد واحد بقيمة 10 دولارات يرفعه إلى 1000 في اليوم."),
        T("Cloudflare Workers AI: 10,000 neurons a day free, then billed. The pool switches it off at 9,000 and always tries it last.", "Cloudflare Workers AI: عشرة آلاف وحدة يومياً مجاناً ثم بأجر. والمجمّع يطفئه عند تسعة آلاف ويجرّبه دائماً في الأخير."),
        T("Claude Max is a subscription and is never pooled: it runs only in Claude Code with your own sign in.", "Claude Max اشتراك ولا يدخل المجمّع أبداً: يعمل فقط في Claude Code بتسجيل دخولك."),
      ],
    },
    {
      head: T("Supply we have not claimed yet", "مصادر لم نأخذها بعد"),
      items: [
        T("Groq: 200,000 tokens a day per model. Its sign up refused our company Google accounts.", "Groq: مئتا ألف رمز يومياً لكل نموذج. ورفض التسجيل حسابات Google الخاصة بالشركة."),
        T("Antigravity: waiting for a sign in.", "Antigravity: ينتظر تسجيل الدخول."),
        T("An OpenCode Zen API key: adds DeepSeek Flash to the long class.", "مفتاح OpenCode Zen: يضيف DeepSeek Flash إلى فئة long."),
        T("OpenRouter's $10 top up: 50 to 1,000 free requests a day.", "شحن OpenRouter بعشرة دولارات: من 50 إلى 1000 طلب مجاني يومياً."),
        T("Eight new free OpenRouter models the harvest found, waiting for a bench (lane test --model).", "ثمانية نماذج OpenRouter مجانية جديدة وجدها الحصاد، تنتظر الاختبار (lane test --model)."),
      ],
    },
    {
      head: T("The classes", "الفئات"),
      items: [
        T("code: writing and editing code with tools. Machine's main model on a free route.", "code: كتابة الكود وتعديله بالأدوات. النموذج الرئيسي لـ Machine على المسار المجاني."),
        T("fast: small steps, subagents, summaries. Machine maps Claude Code's haiku and subagent models here.", "fast: الخطوات الصغيرة والوكلاء الفرعيون والملخصات. وMachine يوجّه إليها نماذج haiku والوكلاء الفرعيين."),
        T("long: long sessions and big inputs; every member has at least 128K of context.", "long: الجلسات الطويلة والمدخلات الكبيرة، ولكل عضو سياق 128 ألفاً على الأقل."),
        T("vision: screenshots and images.", "vision: لقطات الشاشة والصور."),
        T("thrifty: code plus paid rungs at the end, only when a paid source is switched on (none is).", "thrifty: code مع درجات مدفوعة في آخرها، فقط حين يُفعَّل مصدر مدفوع (ولا يوجد)."),
      ],
    },
    {
      head: T("Put it to work", "شغّله"),
      items: [
        T("Write the failing test yourself, name the files, and let the pool make it pass. That is where it does best.", "اكتب الاختبار الفاشل بنفسك، وسمِّ الملفات، ودع المجمّع يُنجحه. فهذا أفضل ما يؤديه."),
        T("From a session: kun-free-work.sh --copy --scope <files> --check \"<test>\" \"<brief>\". You get a patch to read and land.", "من جلسة: kun-free-work.sh --copy --scope <files> --check \"<test>\" \"<brief>\". وتحصل على رقعة تقرؤها وتدمجها."),
        T("From an issue: kun-dispatch send with the same scope and check. A runner does it and marks the issue status:review.", "من مشكلة: kun-dispatch send بالنطاق والفحص نفسيهما. فينجزها المشغّل ويضع على المشكلة status:review."),
        T("By itself: an issue that carries a failing test gets the label pool. One Mac picks up to three a day.", "من تلقاء نفسه: المشكلة التي تحمل اختباراً فاشلاً تأخذ الوسم pool. وجهاز Mac واحد يلتقط حتى ثلاث مشكلات يومياً."),
        T("kun-dispatch land applies the patch and runs its check. You read it, commit it, then close it with landed.", "الأمر kun-dispatch land يطبّق الرقعة ويشغّل فحصها. تقرؤها وتدمجها، ثم تغلقها بالأمر landed."),
        T("lane credit shows what is left today, and how many free runs were proven by a check.", "الأمر lane credit يعرض المتبقي اليوم، وكم تشغيلاً مجانياً أثبته فحص."),
        T("A pool agent never commits. A person reads every patch before it lands.", "وكيل المجمّع لا يدمج شيئاً أبداً. ويقرأ شخص كل رقعة قبل دمجها."),
      ],
    },
    {
      head: T("What may run on it", "ما يجوز تشغيله عليه"),
      lines: [
        T("Free providers may read and keep what they get. Only our own work runs on the pool: code, docs, research, drafts.", "قد يقرأ المزوّدون المجانيون ما يصلهم ويحتفظون به. لذا لا يجري على المجمّع إلا عملنا: الكود والوثائق والبحث والمسودات."),
        T("Client data and secrets stay on your own Claude. Machine refuses a private run on a free route before anything leaves the computer.", "وبيانات العملاء والأسرار تبقى على Claude الخاص بك، وMachine يرفض التشغيل الخاص على مسار مجاني قبل أن يغادر شيء الحاسوب."),
      ],
    },
    {
      head: T("What Machine does with it today", "ما يفعله Machine به اليوم"),
      track: [
        R("Reads kun's catalog of sources", "يقرأ فهرس المصادر في kun", "model/pool.rs load_catalog", "works"),
        R("The health light: green, yellow or red from the ledger and a live probe", "ضوء الصحة: أخضر أو أصفر أو أحمر من السجل وفحص حي", "model/pool.rs health", "works"),
        R("Decides if the pool can serve a chat run now", "يقرر إن كان المجمّع يستطيع خدمة تشغيل محادثة الآن", "model/pool.rs usable", "works"),
        R("Points Claude Code at the pool: main model code, small models fast", "يوجّه Claude Code إلى المجمّع: الرئيسي code والصغير fast", "model/env.rs route_env", "works"),
        R("Kun's own agent loop runs on the code class", "حلقة وكيل Kun الخاصة تعمل على فئة code", "agent/route.rs resolve", "works"),
      ],
    },
  ],
}
