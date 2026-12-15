// docs/stations/compute/safe — keeping compute safe: what can go wrong with each way of getting model power, what protects it, what we must do (databayt/machine#235).
// `works` only where the code was read on 2026-12-15; proposals are `planned`.
import type { Page } from "../../config.ts"
import { B, R, S, T } from "../helpers.ts"

/** Where may this work run? */
const WHERE = [
  S("start", "A piece of work is about to run on a model", "عمل على وشك أن يعمل على نموذج"),
  S("ask", "Is it private: a private department, or a chat that cites client data?", "هل هو خاص: قسم خاص أو محادثة تذكر بيانات عملاء؟", "chat/class.rs run_class", undefined, [
    B("yes", "نعم", [S("end", "Your own Claude only. A free route or a web seat is refused", "على Claude الخاص بك فقط. ويُرفض المسار المجاني ومقعد الويب", "chat/class.rs private_allowed", "works")]),
    B("no", "لا", [
      S("ask", "Does it hold a secret, a key or a password?", "هل يحتوي سراً أو مفتاحاً أو كلمة مرور؟", undefined, undefined, [
        B("yes", "نعم", [S("end", "Your own Claude only. Take the secret out first if you can", "على Claude الخاص بك فقط. أخرج السر أولاً إن أمكن", "chat/class.rs private_allowed", "works")]),
        B("no", "لا", [S("end", "Any option on this page. Pick by cost and speed, and expect prompts may be logged on free tiers", "أي خيار في هذه الصفحة. اختر بالتكلفة والسرعة، وتوقع أن المطالبات قد تُسجَّل في المجانية")]),
      ]),
    ]),
  ]),
]

const SOURCES = [
  T("llama.cpp RPC server README, github.com/ggml-org/llama.cpp/blob/master/tools/rpc/README.md, checked 2026-12-15", "ملف README لخادم RPC في llama.cpp، github.com/ggml-org/llama.cpp/blob/master/tools/rpc/README.md، فُحص 2026-12-15"),
  T("vLLM parallelism and scaling, docs.vllm.ai/en/stable/serving/parallelism_scaling/, checked 2026-12-15", "توسيع vLLM والتوازي، docs.vllm.ai/en/stable/serving/parallelism_scaling/، فُحص 2026-12-15"),
  T("Mesh-LLM, github.com/Mesh-LLM/mesh-llm and engineering.block.xyz/blog/buzz-sharing-compute-powered-by-meshllm, checked 2026-12-15", "Mesh-LLM، github.com/Mesh-LLM/mesh-llm وengineering.block.xyz/blog/buzz-sharing-compute-powered-by-meshllm، فُحص 2026-12-15"),
  T("OpenRouter docs, openrouter.ai/docs, read 2026-12-15", "وثائق OpenRouter، openrouter.ai/docs، قُرئت 2026-12-15"),
  T("kun content/docs/machine/pool.mdx (free tiers may log prompts) and content/docs/hardware.mdx (no inbound ports, Tailscale), read 2026-12-15", "kun content/docs/machine/pool.mdx (المستويات المجانية قد تسجّل المطالبات) وcontent/docs/hardware.mdx (لا منافذ واردة، Tailscale)، قُرئا 2026-12-15"),
]

export const SAFE: Page = {
  id: "compute-safe",
  parent: "compute",
  title: T("Safe", "الأمان"),
  lead: T(
    "Every way of getting model power has its own way to go wrong. This page lists them, what protects each, and what we must do. One rule sits above all of them: private work runs only on your own Claude.",
    "لكل طريقة للحصول على قدرة النماذج طريقتها في الخطأ. تسردها الصفحة وما يحمي كل واحدة وما يجب أن نفعله. وفوقها كلها قاعدة واحدة: العمل الخاص يعمل على Claude الخاص بك فقط.",
  ),
  blocks: [
    { head: T("Where may this work run?", "أين يجوز أن يعمل هذا العمل؟"), flow: WHERE },
    {
      head: T("The rule above all options", "القاعدة فوق كل الخيارات"),
      items: [
        T("Machine already routes private work only to the person's own Claude: the Tech, Business, Sales and Support departments, and any chat that cites client data.", "يوجّه Machine العمل الخاص فقط إلى Claude الخاص بالشخص: أقسام التقنية والأعمال والمبيعات والدعم، وأي محادثة تذكر بيانات عملاء."),
        T("`private_allowed` accepts only the Claude driver, a route that is not free, and no web seat.", "تقبل `private_allowed` مشغّل Claude فقط ومساراً غير مجاني وبلا مقعد ويب."),
        T("`raise_class` lifts a chat to private when its message cites client data, and never lowers it.", "وترفع `raise_class` المحادثة إلى خاصة إذا ذكرت رسالتها بيانات عملاء، ولا تخفضها أبداً."),
        T("So every option below, hosted or local, is for non-private work only. Code: chat/class.rs `private_allowed`, `raise_class`, `run_class`, `refine_allowed`.", "إذن كل خيار أدناه، مستضاف أو محلي، للعمل غير الخاص فقط. الشيفرة: chat/class.rs ‏`private_allowed` و`raise_class` و`run_class` و`refine_allowed`."),
        T("The pool of laptops is already fenced the same way: its only kinds are transcribe, render and encode, never a Claude run (pool/params.rs).", "وتجميع الحواسيب محاط بالسياج نفسه: أنواعه الوحيدة التفريغ والتصيير والترميز، وليس تشغيل Claude أبداً (pool/params.rs)."),
      ],
    },
    {
      head: T("Option by option", "خياراً خياراً"),
      picker: [
        { id: "hosted", title: T("Hosted API", "واجهة مستضافة"), lead: T("A provider such as OpenRouter runs the model.", "مزوّد مثل OpenRouter يشغّل النموذج."), blocks: [{ items: [
          T("What can go wrong: the provider sees the prompt and may log it; a leaked key lets someone spend our money; spend grows without a cap.", "ما قد يسوء: يرى المزوّد المطالبة وقد يسجّلها، ومفتاح مسرّب يتيح لغيرنا إنفاق مالنا، والإنفاق ينمو بلا سقف."),
          T("What protects it: OpenRouter does not log prompts unless the account opts in (openrouter.ai/docs, read 2026-12-15). Provider policies differ, so each provider needs its own check.", "ما يحميه: لا يسجّل OpenRouter المطالبات ما لم يشترك الحساب في ذلك (openrouter.ai/docs، قُرئ 2026-12-15). وسياسات المزوّدين تختلف فيلزم فحص كل مزوّد."),
          T("What we must do: non-private work only; keep the key on kun, not on laptops; set a monthly cap. The $10 cap is a proposal, not decided.", "ما يجب علينا: عمل غير خاص فقط، وإبقاء المفتاح عند kun لا على الحواسيب، ووضع سقف شهري. وسقف 10 دولارات مقترح لا مقرر."),
        ] }] },
        { id: "rented", title: T("Rented GPU", "معالج رسوميات مستأجر"), lead: T("A cloud machine we run the model on.", "جهاز سحابي نشغّل عليه النموذج."), blocks: [{ items: [
          T("What can go wrong: the host can in principle read memory; an open server port is found and used; a forgotten machine keeps billing.", "ما قد يسوء: يستطيع المضيف من حيث المبدأ قراءة الذاكرة، ومنفذ خادم مفتوح يُكتشف ويُستغل، وجهاز منسي يستمر في الفوترة."),
          T("What protects it: no public port, reached only through a tunnel or Tailscale; an auto-stop timer.", "ما يحميه: لا منفذ عام، والوصول عبر نفق أو Tailscale فقط، ومؤقت إيقاف تلقائي."),
          T("What we must do: non-private work only, a spend cap and a named owner who shuts it down.", "ما يجب علينا: عمل غير خاص فقط، وسقف إنفاق، ومسؤول مسمّى يطفئه."),
        ] }] },
        { id: "servers", title: T("Our servers", "خوادمنا"), lead: T("The data-center machines we already have.", "أجهزة مركز البيانات التي نملكها."), blocks: [{ items: [
          T("What can go wrong: a model server is open to the whole network; weights or logs sit on a shared disk; their count and network are not yet known.", "ما قد يسوء: خادم نموذج مفتوح لكل الشبكة، وأوزان أو سجلات على قرص مشترك، وعددها وشبكتها غير معروفين بعد."),
          T("What protects it: it is ours, so prompts do not leave. Keep it behind kun and Tailscale.", "ما يحميه: هي لنا فلا تغادر المطالبات. أبقه خلف kun وTailscale."),
          T("What we must do: count the machines and map their network first (open question), then decide whether it may hold private work. Today the rule keeps private work on Claude anyway.", "ما يجب علينا: عدّ الأجهزة ورسم شبكتها أولاً (سؤال مفتوح) ثم القرار هل تحمل عملاً خاصاً. وقاعدتنا اليوم تبقيه على Claude على أي حال."),
        ] }] },
        { id: "studio", title: T("A Mac Studio on the desk", "ماك ستوديو على المكتب"), lead: T("One machine we own, in the office.", "جهاز واحد نملكه في المكتب."), blocks: [{ items: [
          T("What can go wrong: theft or a failed disk; a server port opened on the router; a power cut.", "ما قد يسوء: سرقة أو عطل قرص، أو منفذ خادم مفتوح على الموجّه، أو انقطاع كهرباء."),
          T("What protects it: kun's hardware.mdx says the box takes no inbound traffic and uses Tailscale, with no router ports open. A UPS is listed there.", "ما يحميه: تقول hardware.mdx عند kun إن الجهاز لا يقبل حركة واردة ويستخدم Tailscale بلا منافذ مفتوحة في الموجّه. وفيها وحدة UPS."),
          T("What we must do: follow that design, encrypt the disk, and keep the model server bound to the Tailscale address only.", "ما يجب علينا: اتباع هذا التصميم، وتشفير القرص، وربط خادم النموذج بعنوان Tailscale فقط."),
        ] }] },
        { id: "split", title: T("Split across laptops", "مقسّم على الحواسيب"), lead: T("One model cut into pieces, one per laptop.", "نموذج واحد مقطّع، جزء لكل حاسوب."), blocks: [{ items: [
          T("What can go wrong: llama.cpp's RPC server README calls it fragile and insecure and says never run it on an open network.", "ما قد يسوء: يصف README لخادم RPC في llama.cpp الخادم بأنه هش وغير آمن ويقول لا تشغّله على شبكة مفتوحة."),
          T("Also: vLLM's multi-node traffic is unencrypted, and a laptop in the group can see the data passing through it.", "وأيضاً: حركة vLLM بين العقد غير مشفرة، والحاسوب في المجموعة يرى البيانات المارّة به."),
          T("What protects it: Mesh-LLM encrypts node traffic with QUIC. Its public mesh is best-effort with no guarantees, so we would need a private one.", "ما يحميه: يشفّر Mesh-LLM حركة العقد بـ QUIC. وشبكته العامة بلا ضمانات، فيلزم شبكة خاصة."),
          T("A wired switch used by us alone is also safer than Wi-Fi.", "والمبدّل السلكي لنا وحدنا أأمن من Wi-Fi."),
          T("What we must do: a closed wired network only, never Wi-Fi or guest networks; non-private work only; test first (the compute-build page).", "ما يجب علينا: شبكة سلكية مغلقة فقط، لا Wi-Fi ولا شبكة ضيوف، وعمل غير خاص فقط، والاختبار أولاً (صفحة compute-build)."),
        ] }] },
        { id: "pool", title: T("The laptop pool", "تجميع الحواسيب"), lead: T("Idle laptops run fixed file jobs.", "حواسيب خاملة تشغّل مهام ملفات ثابتة."), blocks: [{ items: [
          T("What can go wrong: a requester's file runs on another person's computer; a job's files sit on the lender's disk.", "ما قد يسوء: ملف الطالب يعمل على حاسوب شخص آخر، وملفات المهمة على قرص المُعير."),
          T("What protects it: fixed templates, a validated command with no shell, and every call through kun (pool/params.rs, pool/donor_template.rs).", "ما يحميه: قوالب ثابتة وأمر مفحوص بلا صدفة أوامر وكل نداء عبر kun (pool/params.rs وpool/donor_template.rs)."),
          T("What we must do: send no client data or secrets as a job file; tell lenders what lands on their disk.", "ما يجب علينا: ألا نرسل بيانات عملاء أو أسراراً كملف مهمة، وأن نخبر المُعيرين بما يصل إلى أقراصهم."),
        ] }] },
        { id: "free", title: T("The free pool", "المسار المجاني"), lead: T("The free-model gateway in kun's pool.mdx.", "بوابة النماذج المجانية في pool.mdx عند kun."), blocks: [{ items: [
          T("What can go wrong: free tiers may log prompts (pool.mdx). Quotas run dry. A Cloudflare charge of about $25 between 24 Nov and 8 Dec 2026 was a surprise (pool.mdx).", "ما قد يسوء: قد تسجّل المستويات المجانية المطالبات (pool.mdx). وتنفد الحصص. وجاءت رسوم Cloudflare بنحو 25 دولاراً بين 24 نوفمبر و8 ديسمبر 2026 على غير توقع (pool.mdx)."),
          T("What protects it: client data stays on Claude; Machine refuses a free route for private work (`private_allowed`, `refine_allowed`).", "ما يحميه: تبقى بيانات العملاء على Claude، ويرفض Machine المسار المجاني للعمل الخاص (`private_allowed` و`refine_allowed`)."),
          T("What we must do: put our own non-private work only; watch spend on the paid rungs.", "ما يجب علينا: وضع أعمالنا غير الخاصة فقط، ومراقبة الإنفاق في الدرجات المدفوعة."),
        ] }] },
      ],
    },
    {
      head: T("Keys and tokens", "المفاتيح والرموز"),
      items: [
        T("Provider keys stay on kun or in the OS keychain, never in a repo or a laptop's plain files.", "تبقى مفاتيح المزوّدين عند kun أو في سلسلة مفاتيح النظام، لا في مستودع ولا في ملفات عادية على حاسوب."),
        T("The kun machine token opens every /api/machine route, and an agent that can read its own environment could read it.", "رمز kun للجهاز يفتح كل مسارات /api/machine، والوكيل الذي يقرأ بيئته قد يقرؤه."),
        T("Proposal (planned): give an agent only a short-lived token valid for the model routes.", "اقتراح (مخطط): أن يُعطى الوكيل رمزاً قصير العمر صالحاً لمسارات النماذج فقط."),
        T("Prefer Tailscale or a tunnel over open ports; hardware.mdx already says no inbound ports.", "فضّل Tailscale أو نفقاً على المنافذ المفتوحة؛ فـ hardware.mdx تقول أصلاً لا منافذ واردة."),
      ],
    },
    {
      head: T("Our advice", "نصيحتنا"),
      items: [
        T("Keep the rule as it is: private work on your own Claude only, whatever option we add.", "أبقوا القاعدة كما هي: العمل الخاص على Claude الخاص بكم فقط، أياً كان الخيار الذي نضيفه."),
        T("Reason: every other option moves the prompt to someone else's machine or an unproven network. Client data cannot be taken back.", "السبب: كل خيار آخر ينقل المطالبة إلى جهاز غيرنا أو شبكة لم تُجرَّب. وبيانات العملاء لا تُسترد."),
        T("Add the short-lived token before any agent gets a model route of its own.", "أضيفوا الرمز القصير العمر قبل أن ينال أي وكيل مساراً نموذجياً خاصاً به."),
        T("What would change it: a written provider policy we trust for client data, plus an owner decision. None exists today.", "ما قد يغيّرها: سياسة مكتوبة من مزوّد نثق بها لبيانات العملاء مع قرار من المالك. ولا شيء من هذا اليوم."),
      ],
    },
    {
      head: T("Open questions", "أسئلة مفتوحة"),
      items: [
        T("Do we build the short-lived token, and before which feature?", "هل نبني الرمز القصير العمر، وقبل أي ميزة؟"),
        T("Which hosted providers pass our check on logging, and who reads each policy?", "أي المزوّدين المستضافين يجتازون فحصنا لسياسة التسجيل، ومن يقرأ سياسة كل منهم؟"),
        T("Do the data-center machines get Tailscale, and who runs it?", "هل تحصل أجهزة مركز البيانات على Tailscale، ومن يديره؟"),
      ],
    },
    { head: T("Sources", "المصادر"), items: SOURCES },
    {
      head: T("Where it stands", "أين وصلنا"),
      track: [
        R("Private work runs only on your own Claude", "العمل الخاص يعمل على Claude الخاص بك فقط", "chat/class.rs private_allowed", "works"),
        R("A chat that cites client data is raised to private and never lowered", "المحادثة التي تذكر بيانات عملاء تُرفع إلى خاصة ولا تُخفض", "chat/class.rs raise_class", "works"),
        R("The pool runs fixed templates only, never a Claude run", "التجميع يشغّل قوالب ثابتة فقط وليس Claude", "pool/params.rs KINDS", "works"),
        R("A short-lived token valid for the model routes only", "رمز قصير العمر صالح لمسارات النماذج فقط", "machine#235", "planned"),
        R("A monthly spend cap on hosted models", "سقف إنفاق شهري للنماذج المستضافة", "machine#235", "planned"),
      ],
    },
    { discuss: true },
  ],
}
