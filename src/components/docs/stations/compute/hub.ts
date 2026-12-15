// docs/stations/compute/hub — the front page of the Compute folder: what computing power is for us and the five ways to get it (databayt/machine#235).
// Facts and prices are on the pages it links to, each with a source and a check date.
import type { Page } from "../../config.ts"
import { C, R, T } from "../helpers.ts"

export const HUB: Page = {
  id: "compute",
  title: T("Compute", "قوة الحوسبة"),
  lead: T(
    "Where the company gets the computing power to run an open-weight model such as Qwen4-35B-A3B. A decision aid: checked facts, our advice, and what is still open.",
    "من أين تحصل الشركة على قوة الحوسبة لتشغيل نموذج مفتوح الأوزان مثل Qwen4-35B-A3B. أداة للقرار: حقائق مفحوصة، ونصيحتنا، وما بقي مفتوحاً.",
  ),
  blocks: [
    {
      head: T("The pages", "الصفحات"),
      cards: [
        C("compute-power", "Cpu", "What computing power means for a model", "ماذا تعني قوة الحوسبة للنموذج"),
        C("compute-buy", "Package", "Buy a machine", "شراء جهاز"),
        C("compute-build", "Server", "Build our own servers", "بناء خوادمنا"),
        C("compute-cloud", "Coins", "Cloud: hosted API and rented GPU", "السحابة: واجهة مستضافة وبطاقة مستأجرة"),
        C("compute-laptops", "Users", "Team laptops", "حواسيب الفريق"),
        C("compute-compare", "Scale", "Every option side by side", "كل الخيارات جنباً إلى جنب"),
        C("compute-safe", "ShieldCheck", "What is safe to send where", "ما الآمن إرساله وإلى أين"),
        C("compute-decisions", "ListChecks", "Decisions and open questions", "القرارات والأسئلة المفتوحة"),
      ],
    },
    {
      head: T("The whole picture", "الصورة كاملة"),
      lines: [
        T("An open-weight model is a file you can download and run yourself. Running it needs a machine with enough memory to hold the file, and enough speed to answer in a useful time.", "النموذج مفتوح الأوزان ملف تنزّله وتشغّله بنفسك. وتشغيله يحتاج جهازاً فيه ذاكرة تكفي لحمل الملف، وسرعة تكفي ليجيب في وقت مفيد."),
        T("Today nothing we own can run Qwen4-35B-A3B alone: its 4-bit file is 35.2 GB, and our laptops have 8-16 GB. So the question is where the power comes from.", "اليوم لا يستطيع أي جهاز نملكه تشغيل Qwen4-35B-A3B وحده: ملفه بدقة 4 بت حجمه 35.2 GB، وحواسيبنا المحمولة فيها 8-16 GB. فالسؤال: من أين تأتي القوة."),
        T("This work is for non-private jobs only. Private departments (Tech, Business, Sales, Support) and any chat with client data run only on the person's own Claude.", "هذا للأعمال غير الخاصة فقط. الأقسام الخاصة (التقنية والأعمال والمبيعات والدعم) وأي محادثة فيها بيانات عملاء تعمل على Claude الخاص بالشخص فقط."),
      ],
    },
    {
      head: T("Five ways to get it", "خمس طرق للحصول عليها"),
      items: [
        T("Buy: one big machine that holds the model alone. Private and works offline; the money is paid up front.", "الشراء: جهاز كبير واحد يحمل النموذج وحده. خاص ويعمل دون إنترنت، والمال يُدفع مقدماً."),
        T("Build: our own servers in a data center. We run them; today we know only that each has 16 GB (GPU memory or RAM: not known yet).", "البناء: خوادمنا في مركز بيانات. نشغّلها نحن، ولا نعرف اليوم إلا أن لكل منها 16 GB، ولا نعرف أهي ذاكرة بطاقة أم ذاكرة عادية."),
        T("Cloud: a hosted API that charges per token, or a rented GPU that charges per hour. Nothing to buy, the bill is monthly.", "السحابة: واجهة مستضافة تحاسب على الرمز، أو بطاقة مستأجرة تحاسب على الساعة. لا شراء، والفاتورة شهرية."),
        T("Team laptops: either split one model across them (slow, unproven) or use them for many independent jobs at once.", "حواسيب الفريق: إما تقسيم نموذج واحد عليها (بطيء وغير مجرَّب) أو استعمالها لمهام كثيرة مستقلة معاً."),
        T("Free pool: free token allowances from providers, through the Machine gateway. Limited, and prompts may be logged.", "المجمّع المجاني: حصص رموز مجانية من المزودين عبر بوابة Machine. محدودة، وقد تُسجَّل الطلبات."),
      ],
    },
    {
      head: T("Our advice in five lines", "نصيحتنا في خمسة أسطر"),
      items: [
        T("Now: use a hosted provider through a kun gateway with a monthly cap, for non-private work only. This is a proposal until the owner decides.", "الآن: استعمل مزوداً مستضافاً عبر بوابة kun بسقف شهري، للأعمال غير الخاصة فقط. هذا مقترح إلى أن يقرر المالك."),
        T("Buy hardware for privacy, control and offline use, not to save money: at the API prices on the compare page, a rented or bought machine breaks even only at very high token volumes.", "اشترِ العتاد من أجل الخصوصية والتحكم والعمل دون إنترنت، لا لتوفير المال: بأسعار الواجهات في صفحة المقارنة، لا يتعادل الجهاز المستأجر أو المشترى إلا عند أحجام رموز كبيرة جداً."),
        T("If you buy, buy one big unified-memory machine that holds the model alone, not many small ones.", "إن اشتريت، فاشترِ جهازاً واحداً كبيراً بذاكرة موحّدة يحمل النموذج وحده، لا أجهزة صغيرة كثيرة."),
        T("Do not build on splitting one model across laptops before measuring it on 16 GB laptops on one wired switch. Expect it too slow for a coding agent (an estimate).", "لا تبنِ على تقسيم نموذج واحد عبر الحواسيب قبل قياسه على حواسيب 16 GB موصولة بمحوّل واحد بالسلك. توقّع أنه أبطأ مما يحتاجه وكيل البرمجة: تقدير لا قياس."),
        T("Use the laptops for what they do well: many independent jobs in parallel (transcribe, render, encode), and small-model jobs later.", "استعمل الحواسيب فيما تجيده: مهام مستقلة كثيرة بالتوازي (تفريغ وعرض وترميز)، ومهام النماذج الصغيرة لاحقاً."),
      ],
    },
    {
      head: T("Decisions so far", "القرارات حتى الآن"),
      items: [
        T("2026-12-15: the owner wants Qwen4-35B for the team through the Kun app, on their own machines.", "2026-12-15: يريد المالك Qwen4-35B للفريق عبر تطبيق Kun، على أجهزتهم."),
        T("2026-12-15: hosted now, own servers later.", "2026-12-15: مستضاف الآن، وخوادمنا لاحقاً."),
        T("2026-12-15: test the 35B split across 16 GB laptops before building anything.", "2026-12-15: اختبار تقسيم النموذج 35B عبر حواسيب 16 GB قبل بناء أي شيء."),
        T("2026-12-15: docs only for now; nothing is built.", "2026-12-15: وثائق فقط الآن؛ لم يُبنَ شيء."),
        T("Proposed, not decided: a hosted limit of $10 a month.", "مقترح وليس قراراً: سقف مستضاف قدره 10 دولارات شهرياً."),
      ],
    },
    {
      head: T("Where it stands", "أين وصلنا"),
      track: [
        R("The decision aid is written as docs; no model runs locally for the team yet", "أداة القرار مكتوبة كوثائق؛ ولا يعمل نموذج محلي للفريق بعد", "machine#235", "planned"),
        R("An idle-compute pool exists for fixed jobs (transcribe, render, encode), not for models", "يوجد مجمّع طاقة خاملة لمهام ثابتة (تفريغ وعرض وترميز)، لا للنماذج", "pool/mod.rs plugin", "works"),
      ],
    },
    { discuss: true },
  ],
}
