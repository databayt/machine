// docs/stations/compute/build — a distributed cluster to build: the request path, two designs, the software, and the test to run first (databayt/machine#235).
// Every step of the path is `planned`: no code for it exists. Status of each project is from compute-facts (checked 2026-12-15).
import type { Page } from "../../config.ts"
import { R, S, T } from "../helpers.ts"

const P = "machine#235"

export const BUILD: Page = {
  id: "compute-build",
  parent: "compute",
  title: T("Build", "بناء"),
  lead: T(
    "Could our own machines act as one bigger computer for the team? The path of a request, two designs, the software that exists, and the one test to run before anyone builds.",
    "هل تعمل أجهزتنا معاً كحاسوب واحد أكبر للفريق؟ مسار الطلب، وتصميمان، والبرمجيات الموجودة، والاختبار الوحيد الذي يسبق أي بناء.",
  ),
  blocks: [
    {
      head: T("The path of a request (planned)", "مسار الطلب (مخطط)"),
      lines: [T("What we would build for the copies design. None of it exists in the code today.", "ما نبنيه لتصميم النسخ. لا شيء منه موجود في الشيفرة اليوم.")],
      flow: [
        S("start", "A member asks in the Kun app", "عضو يسأل في تطبيق Kun", P, "planned"),
        S("step", "The request reaches the kun gateway", "يصل الطلب إلى بوابة kun", P, "planned"),
        S("step", "It waits in a queue", "ينتظر في طابور", P, "planned"),
        S("step", "A worker that is online and big enough takes it", "يأخذه عامل متصل وكبير بما يكفي", P, "planned"),
        S("end", "The answer streams back to the member", "تعود الإجابة متدفقة إلى العضو", P, "planned"),
      ],
    },
    {
      head: T("Two designs", "تصميمان"),
      items: [
        T("Copies behind a router: each machine holds the whole model, and a queue sends each request to a free machine.", "نسخ خلف موزّع: كل جهاز يحمل النموذج كاملاً، وطابور يرسل كل طلب إلى جهاز فارغ."),
        T("It is simple and survives a machine going offline, but every machine must fit the whole model. Our laptops do not (35.2 GB at 4-bit).", "بسيط ويتحمل غياب جهاز، لكن كل جهاز يجب أن يتسع للنموذج كاملاً. وحواسيبنا لا تتسع (35.2 GB بأربع بتات)."),
        T("One model split across machines: layers or experts are spread out, and every token crosses the machines in turn.", "نموذج واحد مقسوم على أجهزة: تتوزع الطبقات أو الخبراء، ويمر كل رمز بالأجهزة بالتتابع."),
        T("It is the only way small machines hold a big model. It works on one fast wired network and is poor over the internet, where each hop waits for the link.", "هي الطريقة الوحيدة لتحميل نموذج كبير على أجهزة صغيرة. تنجح على شبكة سلكية سريعة واحدة وتسوء عبر الإنترنت لأن كل قفزة تنتظر الوصلة."),
        T("The three registered laptops measured 3.8 to 17 Mbps, so splitting across homes is out; only machines on one switch in one room or one data center qualify.", "سجّلت الحواسيب الثلاثة المسجّلة بين 3.8 و17 Mbps، فالتقسيم بين البيوت مستبعد؛ ولا يصلح إلا ما كان على مبدّل واحد في غرفة واحدة أو مركز بيانات واحد."),
      ],
    },
    {
      head: T("The software", "البرمجيات"),
      lines: [T("Pick one to see what its own pages say. Status checked on GitHub and the project docs, 2026-12-15.", "اختر واحداً لترى ما تقوله صفحاته. الحالة فُحصت على GitHub ووثائق المشروع، 2026-12-15.")],
      picker: [
        { id: "rpc", title: T("llama.cpp RPC، التقسيم عبر الشبكة", "llama.cpp RPC، التقسيم عبر الشبكة"), lead: T("Very active (last push 2026-12-15, 139k stars). Splits a model across machines in proportion to their memory.", "نشط جداً (آخر دفعة 2026-12-15، و139k نجمة). يقسّم النموذج على الأجهزة بنسبة ذاكرتها."), blocks: [{ items: [
          T("Its own README warns: “proof-of-concept development stage... fragile and insecure.”", "يحذّر ملف README نفسه: «proof-of-concept development stage... fragile and insecure.»"),
          T("It also says: “Never run the RPC server on an open network or in a sensitive environment!”", "ويقول أيضاً: «Never run the RPC server on an open network or in a sensitive environment!»"),
          T("So it would sit on a private wired switch only.", "فلا يوضع إلا على مبدّل سلكي خاص."),
          T("Network: optional RDMA (Thunderbolt 5 on macOS 26.2 and later), else TCP. No latency numbers are given.", "الشبكة: RDMA اختياري (Thunderbolt 5 على macOS 26.2 وما بعده)، وإلا TCP. ولا تُذكر أرقام للتأخير."),
        ] }] },
        { id: "exo", title: T("exo، عنقود للأجهزة المحلية", "exo، عنقود للأجهزة المحلية"), lead: T("Apache-2.0, 48.8k stars, last push 2026-11-06, latest release v1.0.71 (2026-04-23), not archived.", "Apache-2.0 و48.8k نجمة، وآخر دفعة 2026-11-06، وآخر إصدار v1.0.71 (2026-04-23)، وغير مؤرشف."), blocks: [{ items: [
          T("Devices must be on the same local network or a Thunderbolt cable; guest Wi-Fi may block discovery.", "يجب أن تكون الأجهزة على الشبكة المحلية نفسها أو كابل Thunderbolt؛ وقد تحجب شبكة الضيوف الاكتشاف."),
          T("RDMA needs macOS 26.2 or later, Thunderbolt 5 and a full mesh of cables.", "يحتاج RDMA إلى macOS 26.2 أو أحدث وThunderbolt 5 وتوصيلاً كاملاً بالكابلات."),
          T("On Linux it runs on CPU only; GPU support is “under development”. Our data-center GPUs are not covered: not checked beyond this.", "وعلى لينكس يعمل بالمعالج فقط ودعم الرسوميات «قيد التطوير». فبطاقات مركز البيانات غير مغطاة: لم نتحقق أبعد من هذا."),
        ] }] },
        { id: "vllm", title: T("vLLM متعدد العقد", "vLLM متعدد العقد"), lead: T("Very active (v0.35.0 on 2026-12-08). The mature server for CUDA GPUs.", "نشط جداً (v0.35.0 في 2026-12-08). الخادم الناضج لبطاقات CUDA."), blocks: [{ items: [
          T("Needs fast links between nodes, “preferably” InfiniBand.", "يحتاج وصلات سريعة بين العقد، ويفضَّل «preferably» InfiniBand."),
          T("Plain TCP sockets are “not efficient for cross-node tensor parallelism”.", "وقابس TCP العادي «not efficient for cross-node tensor parallelism»."),
          T("Its traffic is unencrypted. Use pipeline parallelism across nodes. No numeric thresholds are given.", "وحركته غير مشفّرة. ويُستعمل التوازي بالأنابيب بين العقد. ولا تُذكر عتبات رقمية."),
        ] }] },
        { id: "mesh", title: T("Mesh-LLM، شبكة مشفّرة", "Mesh-LLM، شبكة مشفّرة"), lead: T("Active (last push 2026-12-15, 4.4k stars, Apache-2.0). Pools machines behind one OpenAI-compatible API.", "نشط (آخر دفعة 2026-12-15، و4.4k نجمة، وApache-2.0). يجمع الأجهزة خلف واجهة واحدة متوافقة مع OpenAI."), blocks: [{ items: [
          T("Nodes talk over QUIC with end-to-end encryption.", "تتخاطب العقد عبر QUIC بتشفير من طرف إلى طرف."),
          T("The public mesh, found through Nostr, is “best-effort, no guarantees” (Block's blog), so we would run a private one.", "والشبكة العامة، المكتشفة عبر Nostr، «best-effort, no guarantees» (مدونة Block)، فنشغّل شبكة خاصة بنا."),
          T("How fast it is across our machines: not checked.", "سرعته عبر أجهزتنا: لم نتحقق."),
        ] }] },
        { id: "petals", title: T("Petals، مشروع متوقف", "Petals، مشروع متوقف"), lead: T("No commits since 2024-09-07; last release v2.2.0 on 2023-09-06; not archived.", "لا إيداعات منذ 2024-09-07؛ وآخر إصدار v2.2.0 في 2023-09-06؛ وغير مؤرشف."), blocks: [{ items: [T("Built for volunteers sharing GPUs over the internet. With no recent work we would not build on it.", "صُمم لمتطوعين يتشاركون بطاقات عبر الإنترنت. ومع غياب العمل الحديث لن نبني عليه.")] }] },
        { id: "other", title: T("SGLang وllm-d", "SGLang وllm-d"), lead: T("Both active (pushed 2026-12-15; 39.9k and 5.5k stars). Their multi-node docs were not read: not checked.", "كلاهما نشط (دفعة 2026-12-15؛ و39.9k و5.5k نجمة). ولم نقرأ وثائق العقد المتعددة فيهما: لم نتحقق."), blocks: [{ items: [T("To check: read each project's multi-node page for the network it needs and whether it supports our GPUs and laptops.", "للتحقق: اقرأ صفحة العقد المتعددة في كل مشروع لتعرف الشبكة التي يحتاجها وهل يدعم بطاقاتنا وحواسيبنا.")] }] },
      ],
    },
    {
      head: T("The test to run first", "الاختبار الأول"),
      items: [
        T("Setup: five 16 GB laptops wired to one switch. One is the head and four are workers. Load the 35B model split across them.", "الإعداد: خمسة حواسيب محمولة بذاكرة 16 GB موصولة بمبدّل واحد. واحد رأس وأربعة عمال. حمّل نموذج 35B مقسوماً عليها."),
        T("Measure: load time; reading speed (prefill) at 2k and at 30k tokens; writing speed (decode) in tokens per second.", "القياس: زمن التحميل؛ وسرعة القراءة عند 2k وعند 30k رمز؛ وسرعة الكتابة بالرمز في الثانية."),
        T("Also measure one tool call, and three requests at once.", "وقِس أيضاً استدعاء أداة واحداً، وثلاثة طلبات معاً."),
      ],
    },
    {
      head: T("The proposed bar", "العتبة المقترحة"),
      items: [
        T("Proposed, change it: 30k tokens read in under 2 minutes and 10 or more tokens per second writing is usable for chat and coding.", "مقترحة، غيّرها: قراءة 30k رمز في أقل من دقيقتين وكتابة 10 رموز في الثانية أو أكثر تصلح للمحادثة والبرمجة."),
        T("5 or more tokens per second means background jobs only. Less means drop the split.", "5 رموز في الثانية أو أكثر تعني مهام خلفية فقط. وأقل من ذلك يعني التخلي عن التقسيم."),
        T("The owner expects this test to work. We cannot predict its result.", "يتوقع المالك أن ينجح هذا الاختبار. ولا نستطيع التنبؤ بنتيجته."),
        T("The author's estimate, not a measurement, is that it will be slow: each token passes through all five machines in turn.", "تقدير الكاتب، وهو ليس قياساً، أنه سيكون بطيئاً: فكل رمز يمر بالأجهزة الخمسة بالتتابع."),
        T("A laptop's memory and network are also weak. Only the test settles it.", "وذاكرة الحاسوب المحمول وشبكته ضعيفتان أيضاً. والاختبار وحده يحسم."),
      ],
    },
    {
      head: T("Our advice", "نصيحتنا"),
      items: [
        T("Run the split test before building anything, as the owner chose. Use llama.cpp RPC on a private switch: it is the most active and simplest.", "شغّل اختبار التقسيم قبل بناء أي شيء، كما اختار المالك. واستعمل llama.cpp RPC على مبدّل خاص: فهو الأنشط والأبسط."),
        T("Reason one: the split's speed depends on the network, and no project gives numbers for our case.", "السبب الأول: سرعة التقسيم تتوقف على الشبكة، ولا يعطي أي مشروع أرقاماً لحالتنا."),
        T("Reason two: the copies design needs a machine that holds the whole model, which we do not own yet. It is a design for later.", "السبب الثاني: تصميم النسخ يحتاج جهازاً يحمل النموذج كاملاً ولا نملكه بعد. فهو تصميم لاحق."),
        T("Plan on the laptops being good at many independent jobs in parallel (transcribe, render, encode), not at one big model.", "افترض أن الحواسيب المحمولة جيدة في مهام مستقلة كثيرة بالتوازي (تفريغ وتصيير وترميز)، لا في نموذج كبير واحد."),
        T("What would change it: a result above the proposed bar, or buying one large machine, which makes copies the simpler design.", "ما يغيّرها: نتيجة فوق العتبة المقترحة، أو شراء جهاز كبير واحد فيصير تصميم النسخ الأبسط."),
        T("Private departments and client data stay on the person's own Claude whatever we build.", "الأقسام الخاصة وبيانات العملاء تبقى على Claude الخاص بالشخص مهما بنينا."),
      ],
    },
    {
      head: T("Open questions", "أسئلة مفتوحة"),
      items: [
        T("Is the bar right? 10 tokens per second and 2 minutes for 30k is a guess.", "هل العتبة صحيحة؟ 10 رموز في الثانية ودقيقتان لـ30k تخمين."),
        T("Which five laptops, and who runs the test?", "أي خمسة حواسيب، ومن يجري الاختبار؟"),
        T("How many data-center machines we have, whether their 16 GB is GPU memory or RAM, and what network joins them: not yet known.", "كم جهازاً في مركز البيانات لدينا، وهل الـ 16 GB ذاكرة بطاقة أم ذاكرة عادية، وبأي شبكة تتصل: غير معروف بعد."),
        T("Does the owner want a private Mesh-LLM mesh tried, or llama.cpp RPC only?", "هل يريد المالك تجربة شبكة Mesh-LLM خاصة، أم llama.cpp RPC فقط؟"),
      ],
    },
    {
      head: T("Where it stands", "أين وصلنا"),
      track: [
        R("The request path above (gateway, queue, workers)", "مسار الطلب أعلاه (بوابة وطابور وعمال)", P, "planned"),
        R("Machines that lend idle time for heavy jobs (transcribe, render, encode) through kun", "أجهزة تعير وقتها الفارغ للمهام الثقيلة (تفريغ وتصيير وترميز) عبر kun", "pool/mod.rs plugin", "works"),
        R("The split test on five 16 GB laptops", "اختبار التقسيم على خمسة حواسيب 16 GB", P, "planned"),
        R("Project status checked on GitHub and docs (llama.cpp, exo, vLLM, Mesh-LLM, Petals)", "حالة المشاريع فُحصت على GitHub والوثائق (llama.cpp وexo وvLLM وMesh-LLM وPetals)", P, "works"),
        R("SGLang and llm-d multi-node docs", "وثائق SGLang وllm-d للعقد المتعددة", P, "gap"),
      ],
    },
    {
      head: T("Sources", "المصادر"),
      items: [
        T("llama.cpp RPC: https://github.com/ggml-org/llama.cpp/blob/master/tools/rpc/README.md (2026-12-15)", "تحذير llama.cpp RPC: https://github.com/ggml-org/llama.cpp/blob/master/tools/rpc/README.md (2026-12-15)"),
        T("exo: https://github.com/exo-explore/exo (2026-12-15)", "مشروع exo: https://github.com/exo-explore/exo (2026-12-15)"),
        T("vLLM parallelism: https://docs.vllm.ai/en/stable/serving/parallelism_scaling/ (2026-12-15)", "وثائق vLLM: https://docs.vllm.ai/en/stable/serving/parallelism_scaling/ (2026-12-15)"),
        T("Mesh-LLM: https://github.com/Mesh-LLM/mesh-llm and https://engineering.block.xyz/blog/buzz-sharing-compute-powered-by-meshllm (2026-12-15)", "Mesh-LLM: https://github.com/Mesh-LLM/mesh-llm و https://engineering.block.xyz/blog/buzz-sharing-compute-powered-by-meshllm (2026-12-15)"),
        T("Petals, SGLang, llm-d: GitHub repository pages, read with gh api on 2026-12-15", "Petals وSGLang وllm-d: صفحات المستودعات على GitHub، قُرئت بـgh api في 2026-12-15"),
      ],
    },
    { discuss: true },
  ],
}
