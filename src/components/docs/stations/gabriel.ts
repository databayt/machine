// docs/gabriel — a station of the order chain: the front layer, the split into steps, and the approval rule.
import type { Page } from "../config.ts"
import { B, S, T } from "./helpers.ts"

export const GABRIEL: Page[] = [
  {
    id: "order-gabriel",
    parent: "order",
    title: T("Gabriel", "جبريل"),
    lead: T(
      "Gabriel is the planner and the messenger. A small front layer reads a first message the gate left open, and Gabriel splits an ask that spans several departments into steps and holds some steps for the owner's yes.",
      "جبريل هو المخطِّط والرسول. تقرأ طبقة أمامية صغيرة الرسالة الأولى التي تركتها البوابة مفتوحة، ويقسّم جبريل الطلب الذي يمتد على عدة أقسام إلى خطوات، ويحجز بعض الخطوات لموافقة المالك.",
    ),
    blocks: [
      {
        head: T("What it does", "ما الذي يفعله"),
        lines: [
          T(
            "Most asks are one department's work and pass this station untouched, straight to the department. A one-department ask is never split.",
            "معظم الطلبات عمل قسم واحد وتمرّ من هذه المحطة دون مساس، مباشرة إلى القسم. والطلب ذو القسم الواحد لا يُقسَّم أبداً.",
          ),
        ],
        items: [
          T(
            "The front layer: before any agent runs, a small model reads a first message the gate left open. It answers a greeting, names a department and a route, offers a split, or says it is not sure.",
            "الطبقة الأمامية: قبل أن يعمل أي وكيل، يقرأ نموذج صغير الرسالة الأولى التي تركتها البوابة مفتوحة. فيرد على تحية، أو يسمّي قسماً ومساراً، أو يعرض تقسيماً، أو يقول إنه غير متأكد.",
          ),
          T(
            "The split: an ask for several departments becomes a parent issue and at most 8 step issues, each with one lane and one piece of evidence.",
            "التقسيم: الطلب الموجَّه إلى عدة أقسام يصير قضية أماً وثماني قضايا خطوات على الأكثر، لكل خطوة مسار واحد ودليل واحد.",
          ),
          T(
            "The approval rule: six kinds of action always wait for the owner's yes, whether in a plan, in the queue or in a running agent.",
            "قاعدة الموافقة: ست فئات من الإجراءات تنتظر دائماً موافقة المالك، سواء في الخطة أو في الطابور أو في وكيل يعمل.",
          ),
          T(
            "Gabriel's commands: plan (new, next, status, sweep), queue, run, node and score.",
            "أوامر جبريل: plan (new وnext وstatus وsweep) وqueue وrun وnode وscore.",
          ),
        ],
      },
      {
        head: T("What comes in and what goes out", "ما يدخل وما يخرج"),
        items: [
          T(
            "In: the first message of a new chat after the gate has read it, an ask typed into gabriel plan, or an issue labelled queue.",
            "يدخل: الرسالة الأولى في محادثة جديدة بعد أن تقرأها البوابة، أو طلب مكتوب في gabriel plan، أو قضية موسومة queue.",
          ),
          T(
            "Out: the message runs on with a department, a route or a brief the gate lacked; or a reply to small talk; or a Split into steps card; or issues opened only when you press Open.",
            "يخرج: تمضي الرسالة ومعها قسم أو مسار أو موجز كانت البوابة تفتقر إليه؛ أو رد على حديث عابر؛ أو بطاقة «قسّمها إلى خطوات»؛ أو قضايا لا تُفتح إلا حين تضغط «افتحها».",
          ),
        ],
      },
      {
        head: T("Status and open items", "الحال والمفتوح"),
        items: [
          T(
            "From gabriel score --days 30 on 2026-12-05: 1 plan made, 2 order-steps opened and both closed, no needs-owner step waiting, no stuck plan. Decompose costs one opus call per plan.",
            "من gabriel score --days 30 في 2026-12-05: خطة واحدة، وفُتحت خطوتان وأُغلقتا، ولا خطوة needs-owner تنتظر، ولا خطة عالقة. ويكلّف التفكيك استدعاء opus واحداً لكل خطة.",
          ),
          T(
            "By design: plan next runs one step per call, and the maintain tick runs only plan sweep, which closes finished plans and never runs a step. Running steps unattended is the owner's choice.",
            "بالتصميم: يشغّل plan next خطوة واحدة في كل استدعاء، ولا تشغّل نبضة الصيانة إلا plan sweep الذي يُغلق الخطط المنتهية ولا يشغّل أي خطوة. وتشغيل الخطوات دون مرافقة قرار المالك.",
          ),
          T(
            "Check: gabriel plan --dry with an ask, and gabriel plan sweep --dry, show what would happen without opening anything.",
            "افحص: gabriel plan --dry مع طلب، وgabriel plan sweep --dry، يريان ما سيحدث دون فتح شيء.",
          ),
        ],
      },
    ],
  },
  {
    id: "order-gabriel-front",
    parent: "order-gabriel",
    title: T("The front layer", "الطبقة الأمامية"),
    lead: T(
      "A small model reads the first message of a new chat when the gate left it open, before any agent runs. It decides one of four things, and anything it cannot use leaves the send exactly as it was.",
      "يقرأ نموذج صغير الرسالة الأولى في محادثة جديدة حين تتركها البوابة مفتوحة، قبل أن يعمل أي وكيل. ويقرّر أحد أربعة أمور، وأي شيء لا يستطيع التطبيق استخدامه يترك الإرسال كما كان تماماً.",
    ),
    blocks: [
      {
        head: T("The path of a first message", "مسار الرسالة الأولى"),
        flow: [
          S("start", "You send the first message of a new chat.", "ترسل الرسالة الأولى في محادثة جديدة.", "chat/content.tsx currentFront"),
          S("step", "The gate reads the text first. It makes no model call.", "تقرأ البوابة النص أولاً. ولا تستدعي أي نموذج.", "gate/prepare.ts runPrepare"),
          S("ask", "Is a reader set up for this send?", "هل هناك قارئ لهذا الإرسال؟", "front/actions.ts currentFront", undefined, [
            B("no", "لا", [S("end", "The message runs on as it always did. There is no trace line.", "تمضي الرسالة كما كانت دائماً. ولا يظهر سطر في أثر التشغيل.")]),
            B("yes", "نعم", [S("step", "The setting picks the source: Haiku, this computer or both.", "يختار الإعداد المصدر: Haiku أو هذا الجهاز أو الاثنان.", "front/choice.ts chooseSource")]),
          ]),
          S("ask", "Did the gate leave something open?", "هل تركت البوابة شيئاً مفتوحاً؟", "front/flow.ts gateLeftOpen", undefined, [
            B("no", "لا", [S("end", "Nobody is asked. The trace line says why, and the message runs on.", "لا يُسأل أحد. ويقول سطر الأثر السبب، وتمضي الرسالة.", "front/flow.ts frontStage")]),
            B("yes", "نعم", [S("step", "Ask for the decision. For a loose text, ask for the brief too.", "يُطلب القرار. وللنص الفضفاض يُطلب الموجز أيضاً.", "front/flow.ts frontStage")]),
          ]),
          S("ask", "What does it decide?", "ماذا يقرّر؟", "front/flow.ts frontStage", undefined, [
            B("answer", "أجب", [S("end", "If nothing is placed and nothing is attached, the reply shows in the chat and no agent starts. Otherwise the message runs on.", "إن لم يوضع شيء ولم يُرفق شيء، يظهر الرد في المحادثة ولا يبدأ أي وكيل. وإلا تمضي الرسالة.")]),
            B("split", "قسّم", [S("end", "The Split into steps card opens in place of a run, unless this department's chats are private.", "تُفتح بطاقة «قسّمها إلى خطوات» بدل التشغيل، إلا إذا كانت محادثات هذا القسم خاصة.")]),
            B("delegate", "فوّض", [S("step", "Fill the department and the route the gate left open.", "يملأ القسم والمسار اللذين تركتهما البوابة مفتوحين.")]),
            B("unsure or failed", "غير متأكد أو فشل", [S("step", "Nothing changes.", "لا يتغيّر شيء.")]),
          ]),
          S("step", "A loose text goes on with the brief in place of the refine. With no brief, the refine runs once as before.", "يمضي النص الفضفاض ومعه الموجز بدل التنقيح. وإن لم يأتِ موجز يعمل التنقيح مرة واحدة كما كان.", "gate/prepare.ts looseRefine"),
          S("end", "The message runs on, and the front layer's note is kept on the run's trace.", "تمضي الرسالة، ويُحفظ سجل الطبقة الأمامية في أثر التشغيل.", "chat/trace-pure.ts traceFront"),
        ],
      },
      {
        head: T("When it is not asked", "متى لا تُسأل"),
        lines: [
          T(
            "The front layer reads only the first message of a new chat, and only when the gate left something open. Two groups of reasons leave it out.",
            "لا تقرأ الطبقة الأمامية إلا الرسالة الأولى في محادثة جديدة، ولا تقرؤها إلا إذا تركت البوابة شيئاً مفتوحاً. وتُخرجها مجموعتان من الأسباب.",
          ),
        ],
        items: [
          T(
            "No call and no trace line: the message goes to a code agent or a chat seat you picked, not to Kun's own run.",
            "لا نداء ولا سطر في الأثر: الرسالة ذاهبة إلى وكيل برمجي أو مقعد محادثة اخترته، لا إلى تشغيل كُن نفسه.",
          ),
          T("No call and no trace line: the setting is Off.", "لا نداء ولا سطر في الأثر: الإعداد «إيقاف»."),
          T(
            "No call and no trace line: you closed the split card on this message and sent the same words again. It goes on once without the front layer, so the card does not open twice.",
            "لا نداء ولا سطر في الأثر: أغلقتَ بطاقة التقسيم على هذه الرسالة وأرسلت الكلمات نفسها مرة ثانية. فتمضي مرة واحدة دون الطبقة الأمامية حتى لا تُفتح البطاقة مرتين.",
          ),
          T(
            "No call and no trace line: Rust could not read the text, so the gate has nothing placed and there is nothing for the front layer to complete.",
            "لا نداء ولا سطر في الأثر: تعذّرت على Rust قراءة النص، فلا شيء وضعته البوابة وليس أمام الطبقة الأمامية ما تُكمله.",
          ),
          T(
            "Skipped with a reason on the trace: the text is empty (empty), or it is already a filled formula that starts with a Task heading (formula).",
            "تُتخطّى مع سبب في الأثر: النص فارغ (empty)، أو هو صيغة مملوءة تبدأ بعنوان Task (formula).",
          ),
          T(
            "Skipped with a reason on the trace: the gate placed it. It found a department and a formula and the text is not loose (placed). A text is loose when it has fewer than 3 words or no department was found.",
            "تُتخطّى مع سبب في الأثر: وضعتها البوابة. وجدت قسماً وصيغة والنص ليس فضفاضاً (placed). ويكون النص فضفاضاً إذا قلّ عن 3 كلمات أو لم يُوجد قسم.",
          ),
          T(
            "Skipped with a reason on the trace: the text is over 6000 characters (too_long). The server refuses longer text and never cuts it.",
            "تُتخطّى مع سبب في الأثر: النص أطول من 6000 حرف (too_long). فالخادم يرفض النص الأطول ولا يقصّه.",
          ),
        ],
      },
      {
        head: T("The four decisions, what the app accepts, and the brief", "القرارات الأربعة وما يقبله التطبيق والموجز"),
        lines: [
          T(
            "The gate's department and formula always stand. The model proposes, and the app checks every answer again before it acts. A department or route outside the eight departments and the three routes is dropped.",
            "قسم البوابة وصيغتها يبقيان دائماً. والنموذج يقترح، ويفحص التطبيق كل جواب مرة أخرى قبل أن يعمل به. وأي قسم أو مسار خارج الأقسام الثمانية والمسارات الثلاثة يُسقَط.",
          ),
        ],
        items: [
          T(
            "Answer: greetings and small talk only. The app shows the reply only when the gate placed no department and no formula, nothing is attached, and the reply has words (at most 4000 characters). Otherwise the message runs on (gate_placed). No agent starts and no session begins, so the next message is a first message again.",
            "أجب: التحيات والحديث العابر فقط. ولا يعرض التطبيق الرد إلا إذا لم تضع البوابة قسماً ولا صيغة، ولم يُرفق شيء، وفي الرد كلام (4000 حرف على الأكثر). وإلا تمضي الرسالة (gate_placed). ولا يبدأ وكيل ولا جلسة، فتُعدّ الرسالة التالية رسالة أولى من جديد.",
          ),
          T(
            "Delegate: it names a department and a route (quick, do or plan). It may fill an empty department, and only one you may use (unauthorised otherwise); the app then reads the gate again for that department. If that read is refused, the gate's own placement stands (unreadable).",
            "فوّض: يسمّي قسماً ومساراً (quick أو do أو plan). وله أن يملأ قسماً فارغاً، وبشرط أن يكون قسماً يحق لك استخدامه (وإلا unauthorised)؛ ثم يقرأ التطبيق البوابة من جديد لذلك القسم. وإن رُفضت القراءة بقي توزيع البوابة كما هو (unreadable).",
          ),
          T(
            "Delegate, the route: the department's own route with that meaning. Plan is the route that runs read-only; quick and do are the working routes of those names. A formula that names its route keeps it. A department with no such route keeps the gate's route (no_route). A delegate with no known department counts as unsure.",
            "فوّض، المسار: مسار القسم نفسه الذي يحمل ذلك المعنى. plan هو المسار الذي يعمل للقراءة فقط؛ وquick وdo مساران عاملان بهذين الاسمين. والصيغة التي تسمّي مسارها تحتفظ به. والقسم الذي ليس له مثل هذا المسار يبقى على مسار البوابة (no_route). والتفويض بلا قسم معروف يُعدّ غير متأكد.",
          ),
          T(
            "Split: the message asks two or more departments for different pieces of work. The card opens in place of a run, and nothing opens as an issue until you press Open as issues. A private department is never offered a split, because its steps would become public issues (private). A text over 4000 characters runs on instead (too_long).",
            "قسّم: تطلب الرسالة من قسمين أو أكثر أعمالاً مختلفة. وتُفتح البطاقة بدل التشغيل، ولا يُفتح شيء كقضية حتى تضغط «افتحها». والقسم الخاص لا يُعرض عليه تقسيم أبداً لأن خطواته ستصير قضايا علنية (private). والنص الأطول من 4000 حرف يمضي بدل ذلك (too_long).",
          ),
          T(
            "Unsure: the old path, unchanged. An answer with no words also counts as unsure.",
            "غير متأكد: المسار القديم كما هو. والجواب بلا كلام يُعدّ هو أيضاً غير متأكد.",
          ),

          T(
            "The brief, what it is: a task line, up to 12 details and up to 8 open questions. Your own words follow it unchanged, so a rewrite never costs you anything.",
            "الموجز، ما هو: سطر للمهمة، وحتى 12 تفصيلاً، وحتى 8 أسئلة مفتوحة. وتأتي كلماتك بعده كما كتبتها، فلا يكلّفك أي إعادة صياغة شيئاً.",
          ),
          T(
            "The brief, what it replaces: the sonnet refine, which the gate runs for a loose text when no brief is available.",
            "الموجز، ما يحلّ محله: تنقيح sonnet الذي تشغّله البوابة للنص الفضفاض حين لا يتوفر موجز.",
          ),
          T(
            "The brief, when it is asked, with Haiku: in the same wait as the decision, both at once. With the Both setting: after the decision, and only when the message runs on (delegate or unsure), so a greeting makes no second call.",
            "الموجز، متى يُطلب، مع Haiku: في الانتظار نفسه الذي يُطلب فيه القرار، الاثنان معاً. ومع «الاثنان»: بعد القرار، وفقط إن مضت الرسالة (فوّض أو غير متأكد)، فلا تكلّف التحية نداءً ثانياً.",
          ),
          T(
            "The brief, when none comes: this computer writes none, and a brief that fails shows as brief: followed by the reason on the trace. Either way the refine runs once as it did before the front layer existed.",
            "الموجز، إن لم يأتِ: هذا الجهاز لا يكتب موجزاً، والموجز الذي يفشل يظهر في الأثر بعبارة brief: ثم السبب. وفي الحالتين يعمل التنقيح مرة واحدة كما كان قبل الطبقة الأمامية.",
          ),
        ],
      },
      {
        head: T("The four settings", "الإعدادات الأربعة"),
        lines: [
          T(
            "Settings, General: the row Quick read of my first message, next to Send to. A setting that cannot be read counts as Haiku.",
            "الإعدادات ثم عام: صف «قراءة سريعة لرسالتي الأولى» بجوار «أرسل إلى». والإعداد الذي لا يمكن قراءته يُعدّ Haiku.",
          ),
        ],
        items: [
          T(
            "Haiku (the default): Claude Haiku 5.5 on Kun's server, with the company key. It decides, and writes the brief in the same wait.",
            "Haiku (الافتراضي): Claude Haiku 5.5 على خادم كُن بمفتاح الشركة. يقرّر ويكتب الموجز في الانتظار نفسه.",
          ),
          T(
            "This computer: a small model on this computer, an optional download of about 1.6 GB. It only decides and writes no brief. Your first message never goes to Haiku under this setting, not even a split. If the model is not installed or is too slow, the trace says so and nobody else reads the message.",
            "هذا الجهاز: نموذج صغير على هذا الجهاز، تنزيل اختياري بحجم نحو 1.6 جيجابايت. يقرّر فقط ولا يكتب موجزاً. ولا تذهب رسالتك الأولى إلى Haiku مع هذا الإعداد، ولا حتى للتقسيم. وإن لم يكن النموذج مثبّتاً أو كان بطيئاً جداً يقول الأثر ذلك ولا يقرأ الرسالةَ أحدٌ غيره.",
          ),
          T(
            "Both: this computer reads first. Haiku is asked when this computer is unsure, fails or times out, or when the message looks like several jobs. Haiku writes the brief. If this computer cannot be used, Both acts as Haiku.",
            "الاثنان: يقرأ هذا الجهاز أولاً. ويُسأل Haiku حين لا يكون هذا الجهاز متأكداً أو يفشل أو تنتهي مهلته، أو حين تبدو الرسالة عدة مهام. ويكتب Haiku الموجز. وإن تعذّر استخدام هذا الجهاز يعمل «الاثنان» كما يعمل Haiku.",
          ),
          T(
            "Off: nobody reads the message and every first message goes straight on.",
            "إيقاف: لا أحد يقرأ الرسالة، وتمضي كل رسالة أولى مباشرة.",
          ),
          T(
            "Several jobs: the app flags a message with any one of three signs. The gate's plan check passes (two departments score 2 or more, or wording that hands parts to several people). Two different departments are named. Or two action verbs appear anywhere, in English or Arabic.",
            "عدة مهام: يعلّم التطبيق الرسالة بأي علامة من ثلاث. أن يجتاز فحص الخطة في البوابة (قسمان بنقطتين فأكثر، أو صياغة توزّع أجزاء على عدة أشخاص). أو أن يُذكر قسمان مختلفان. أو أن يظهر فعلا أمر في أي موضع، بالإنجليزية أو العربية.",
          ),
          T(
            "The test is deliberately keen: a wrong flag only costs a wait on the bigger reader.",
            "والفحص حاد عمداً: فالتعليم الخاطئ لا يكلّف إلا انتظاراً عند القارئ الأكبر.",
          ),
          T(
            "Several jobs, by setting: with Both, Haiku decides it. With This computer, the message is not shown to the small model at all (several) and goes on the old path. With Haiku the flag changes nothing.",
            "عدة مهام، حسب الإعداد: مع «الاثنان» يقرّر Haiku فيها. ومع «هذا الجهاز» لا تُعرض الرسالة على النموذج الصغير أصلاً (several) وتمضي في المسار القديم. ومع Haiku لا يغيّر التعليم شيئاً.",
          ),
        ],
      },
      {
        head: T("What is sent, the limits and where you see it", "ما يُرسل والحدود وأين تراه"),
        items: [
          T(
            "Sent to Haiku: the text with credentials replaced by [redacted] (emails and phone numbers are not touched), the kind of job, the department when it is known, and the repo for a split. It goes with the machine token. The server redacts again and refuses text that still looks like a secret. Nothing is logged here.",
            "يُرسل إلى Haiku: النص بعد استبدال الأسرار بـ [redacted] (البريد والهاتف لا يُمسّان)، ونوع المهمة، والقسم إن كان معروفاً، والمستودع للتقسيم. ويذهب برمز الجهاز. ويُنقّي الخادم مرة أخرى ويرفض النص الذي ما زال يشبه سراً. ولا يُسجَّل شيء هنا.",
          ),
          T(
            "Haiku may read private first messages (decided 2026-12-07); the worker that does private work is unchanged.",
            "وقد يقرأ Haiku الرسائل الأولى الخاصة (قرار 2026-12-07)؛ والعامل الذي ينفّذ العمل الخاص لم يتغيّر.",
          ),
          T(
            "Sent to this computer's model: the same redacted text, to the model running on this computer only, on port 18391.",
            "يُرسل إلى نموذج هذا الجهاز: النص المنقّى نفسه، إلى النموذج العامل على هذا الجهاز وحده، على المنفذ 18391.",
          ),
          T(
            "Length: 6000 characters for a decision or a brief, 4000 for a split, counted in UTF-16 units as the server counts.",
            "الطول: 6000 حرف للقرار أو الموجز، و4000 للتقسيم، تُحسب بوحدات UTF-16 كما يحسبها الخادم.",
          ),
          T(
            "Time, Haiku: the app waits 12 seconds for one answer (timeout); the server's own limit is 20.",
            "المهلة مع Haiku: ينتظر التطبيق 12 ثانية لجواب واحد (timeout)، وحدّ الخادم نفسه 20.",
          ),
          T(
            "Time, this computer: 20 seconds per call, starting the model included. If the model is still loading when the 20 seconds end, the call times out and it keeps loading for the next one. A computer is judged too slow when one fixed decision takes over 15 seconds or it has under about 3 GB of memory to spare.",
            "والمهلة مع هذا الجهاز: 20 ثانية للنداء الواحد بما فيها تشغيل النموذج. وإن كان النموذج ما زال يُحمَّل حين تنتهي الثواني العشرون ينتهي النداء بمهلته ويواصل التحميل للنداء التالي. ويُعدّ الجهاز بطيئاً جداً حين يستغرق قرار واحد ثابت أكثر من 15 ثانية أو حين تقلّ ذاكرته الفارغة عن نحو 3 جيجابايت.",
          ),
          T(
            "Spending: the team shares $10 a month from the plan's included credits, and the server stops at $9.50 (capped, or billing when the API says the credits are gone). Each login has 200 calls a day, counted by UTC day (daily). If the server side is switched off, the reason shown is off.",
            "الصرف: يتشارك الفريق 10 دولارات شهرياً من رصيد الخطة المضمَّن، ويتوقف الخادم عند 9.50 (capped، أو billing حين يقول الـ API إن الرصيد نفد). ولكل حساب 200 نداء في اليوم، يُحسب باليوم UTC (daily). وإن كان جانب الخادم مُوقَفاً فالسبب الظاهر هو off.",
          ),
          T(
            "Failure: offline, no token, timeout, bad JSON, any non-200 answer, a reply outside the lists, a cap reached. Each comes back as a reason, the message goes on as it always did, and a send is never lost.",
            "الفشل: دون اتصال، أو بلا رمز، أو انتهاء المهلة، أو JSON معطوب، أو أي جواب غير 200، أو رد خارج القوائم، أو بلوغ سقف. يرجع كل منها سبباً، وتمضي الرسالة كما كانت دائماً، فلا يضيع إرسال.",
          ),
          T(
            "Where you see it: the trace folded under the reply has a Front layer line with who read it, what it decided, what the app used (the answer, the split card, the department, the route, the brief with its wait) and what it did not use and why, with the wait in milliseconds. The closed line names the source when something was used. A send you stopped shows stopped.",
            "أين تراه: في أثر التشغيل المطوي تحت الرد سطر «الطبقة الأمامية» فيه من قرأ الرسالة، وماذا قرّر، وما استخدمه التطبيق (الجواب أو بطاقة التقسيم أو القسم أو المسار أو الموجز مع انتظاره)، وما لم يستخدمه وسببه، مع الانتظار بالمللي ثانية. ويذكر السطر المغلق المصدر إذا استُخدم شيء. والإرسال الذي أوقفته يظهر فيه stopped.",
          ),
          T(
            "Where it is stored: in the trace on the run's finish line of your local prompt ledger, at most 32 KB. It stays on this computer and is never uploaded.",
            "أين يُحفظ: في أثر التشغيل على سطر نهاية التشغيل في سجل الطلبات المحلي، بحد أقصى 32 كيلوبايت. ويبقى على هذا الجهاز ولا يُرفع أبداً.",
          ),
        ],
      },
    ],
  },
  {
    id: "order-gabriel-split",
    parent: "order-gabriel",
    title: T("Split into steps", "قسّمها إلى خطوات"),
    lead: T(
      "An ask that spans several departments becomes a plan: a parent issue and up to 8 steps, shown to you first. Nothing opens until you press Open as issues.",
      "الطلب الذي يمتد على عدة أقسام يصير خطة: قضية أماً وحتى 8 خطوات، تُعرض عليك أولاً. ولا يُفتح شيء حتى تضغط «افتحها كمشكلات».",
    ),
    blocks: [
      {
        head: T("When an ask is split", "متى يُقسَّم الطلب"),
        items: [
          T(
            "Machine chat: the first message addresses two or more departments (each scoring 2 or more in the gate), or hands parts to several people ('have marketing … and sales …', 'coordinate', «نسّق»). A link under the first answer opens the card. The front layer can also open it in place of a run.",
            "محادثة Machine: تخاطب الرسالة الأولى قسمين أو أكثر (كل منهما بنقطتين فأكثر في البوابة)، أو توزّع أجزاء على عدة أشخاص («have marketing … and sales …» أو «coordinate» أو «نسّق»). ويفتح رابط تحت الجواب الأول البطاقة. ويمكن للطبقة الأمامية أن تفتحها بدل التشغيل.",
          ),
          T(
            "Private chats: the chat must run in a department whose data class is own, because steps open as issues, mostly public. A private chat is never offered a plan.",
            "المحادثات الخاصة: يجب أن تجري المحادثة في قسم فئة بياناته own لأن الخطوات تُفتح كقضايا، معظمها عام. والمحادثة الخاصة لا تُعرض عليها خطة أبداً.",
          ),
          T(
            "An issue open in the app: the same card shows, but each step is a button that starts that step, and nothing is opened as issues.",
            "قضية مفتوحة في التطبيق: تظهر البطاقة نفسها، لكن كل خطوة زر يبدأها، ولا يُفتح شيء كقضايا.",
          ),
          T(
            "Terminal: when someone runs gabriel plan with the ask.",
            "الطرفية: حين يشغّل أحد gabriel plan مع الطلب.",
          ),
          T(
            "The queue: never. A queue issue runs as one task.",
            "الطابور: أبداً. وقضية queue تُنفَّذ كمهمة واحدة.",
          ),
        ],
      },
      {
        head: T("From ask to opened issues", "من الطلب إلى القضايا المفتوحة"),
        flow: [
          S("start", "The card opens for an ask of 1 to 4000 characters.", "تُفتح البطاقة لطلب من 1 إلى 4000 حرف.", "gabriel/plan-card.tsx PlanCard"),
          S("step", "The app runs gabriel plan --dry --json, up to 5 minutes. The preview is saved under ~/.kun/machine/plans.", "يشغّل التطبيق gabriel plan --dry --json، حتى 5 دقائق. ويُحفظ العرض تحت ‎~/.kun/machine/plans.", "gabriel/rust.rs gabriel_plan"),
          S("ask", "Is a repo chosen, and is the setting Haiku or Both?", "هل اختير مستودع، وهل الإعداد Haiku أو الاثنان؟", "gabriel/rust.rs dry_plan", undefined, [
            B("yes", "نعم", [S("step", "Haiku proposes the steps first. The planner checks them with no model call. If they fail, the decompose call runs.", "يقترح Haiku الخطوات أولاً. ويفحصها المخطِّط دون استدعاء نموذج. وإن فشلت يعمل استدعاء التفكيك.", "front/rust.rs split_steps")]),
            B("no", "لا", [S("step", "The decompose call runs: one call on the judge lane.", "يعمل استدعاء التفكيك: نداء واحد على مسار الحكم.")]),
          ]),
          S("step", "The steps are validated by code, not by a model.", "تُتحقق الخطوات بالشيفرة لا بنموذج."),
          S("step", "The card lists each step with its department, lane, what it waits for, and which steps need your yes.", "تسرد البطاقة كل خطوة بقسمها ومسارها وما تنتظره، وأي الخطوات تحتاج موافقتك.", "gabriel/plan-card.tsx PlanCard"),
          S("ask", "Do you press Open as issues?", "هل تضغط «افتحها كمشكلات»؟", "gabriel/actions.ts gabrielOpen", undefined, [
            B("no", "لا", [S("end", "You cancel. Nothing was opened.", "تلغي. ولم يُفتح شيء.")]),
            B("yes", "نعم", [S("step", "gabriel plan --steps-file replays exactly the previewed steps, with no second model call.", "يعيد gabriel plan --steps-file الخطوات المعروضة نفسها بلا استدعاء نموذج ثانٍ.", "gabriel/rust.rs gabriel_open")]),
          ]),
          S("step", "The public guard checks the ask and every step. The parent opens with a key from the repo and the ask, so the same ask never opens twice. Each step becomes a sub-issue in its own repo, in dependency order, linked natively to the parent.", "يفحص الحارس العام الطلب وكل خطوة. ويُفتح الأب بمفتاح من المستودع والطلب فلا يُفتح الطلب نفسه مرتين. وتصبح كل خطوة قضية فرعية في مستودعها بترتيب الاعتماديات، مرتبطة أصلاً بالأب."),
          S("end", "The saved preview is deleted, so it cannot be opened a second time.", "يُحذف العرض المحفوظ فلا يمكن فتحه مرة ثانية."),
        ],
      },
      {
        head: T("The decompose call and its checks", "استدعاء التفكيك وفحوصه"),
        items: [
          T(
            "The call: one run on the judge lane (opus, high effort), at most 3 turns and 300 seconds, as job gabriel:plan. A judge lane set to a Fable model is refused, because Fable runs only in attended sessions.",
            "الاستدعاء: تشغيل واحد على مسار الحكم (opus وجهد عالٍ)، 3 أدوار و300 ثانية كحد أقصى، بالمهمة gabriel:plan. ويُرفض مسار حكم بنموذج Fable لأن Fable يعمل فقط في الجلسات المرافَقة.",
          ),
          T(
            "The rules it is given: at most 8 steps, each one lane, 30 minutes or less, with one piece of evidence. Parallel steps carry no depends_on. No publish, production deploy, spend, message or delete step unless the ask names it.",
            "القواعد التي يُعطاها: 8 خطوات كحد أقصى، لكل واحدة مسار واحد و30 دقيقة أو أقل ودليل واحد. والخطوات المتوازية بلا depends_on. ولا خطوة نشر أو نشر إلى الإنتاج أو صرف أو مراسلة أو حذف ما لم يسمّها الطلب.",
          ),
          T(
            "The checks: each step needs a title and an acceptance line, a known department or sub-department, a known formula if it names one, and a lane in lookup, research, build, mechanical or free. The judge lane is refused. Dependencies must exist and have no cycle.",
            "الفحوص: تحتاج كل خطوة عنواناً وسطر قبول وقسماً أو قسماً فرعياً معروفاً وصيغة معروفة إن سمّت واحدة ومساراً من lookup أو research أو build أو mechanical أو free. ومسار الحكم مرفوض. ويجب أن توجد الاعتماديات وألا تكون دائرية.",
          ),
          T(
            "Steps from Haiku face the app's check first: 1 to 8 steps, a known department, one of the first four lanes, and a valid repo. A step that fails it sends the card back to the decompose call.",
            "الخطوات القادمة من Haiku تمرّ أولاً بفحص التطبيق: من 1 إلى 8 خطوات، وقسم معروف، ومسار من أول أربعة، ومستودع صالح. والخطوة التي تفشل فيه ترجع بالبطاقة إلى استدعاء التفكيك.",
          ),
        ],
      },
      {
        head: T("After it is open", "بعد الفتح"),
        items: [
          T(
            "Refresh: the card reads each child's state: closed, needs the owner, running, in review, blocked or ready.",
            "التحديث: تقرأ البطاقة حالة كل قضية فرعية: مغلقة أو تحتاج المالك أو قيد التنفيذ أو قيد المراجعة أو متوقفة أو جاهزة.",
          ),
          T(
            "Run: gabriel plan next picks the first ready step by number. A step is not ready if it is closed, needs-owner, running, in review, or waiting on an open dependency. At most 2 run at once on this Mac. The run ticks the acceptance box once it holds, and the step then waits for the accept loop.",
            "التشغيل: يختار gabriel plan next أول خطوة جاهزة بالرقم. ولا تكون الخطوة جاهزة إن كانت مغلقة أو needs-owner أو قيد التشغيل أو قيد المراجعة أو تنتظر اعتمادية مفتوحة. ويعمل على هذا الحاسوب اثنتان كحد أقصى في آن. ويؤشّر التشغيل خانة القبول حين تتحقق، ثم تنتظر الخطوة حلقة القبول.",
          ),
          T(
            "Close: a parent closes when all its steps are closed. Since kun db2a44d, gabriel plan sweep closes every finished plan on each maintain tick, where before it waited for someone to run plan status.",
            "الإغلاق: يُغلق الأب حين تُغلق كل خطواته. ومنذ kun db2a44d يغلق gabriel plan sweep كل خطة منتهية في كل نبضة صيانة، بعد أن كانت تنتظر أن يشغّل أحد plan status.",
          ),
        ],
      },
    ],
  },
  {
    id: "order-gabriel-approval",
    parent: "order-gabriel",
    title: T("The approval rule", "قاعدة الموافقة"),
    lead: T(
      "Six kinds of action always wait for the owner's yes. The rule is checked three times: when a plan is made, when an ask enters the queue, and while an agent runs.",
      "ست فئات من الإجراءات تنتظر دائماً موافقة المالك. وتُفحص القاعدة ثلاث مرات: حين تُصنع الخطة، وحين يدخل الطلب الطابور، وأثناء عمل الوكيل.",
    ),
    blocks: [
      {
        head: T("The six rules", "القواعد الست"),
        lines: [
          T(
            "Unattended work may read, build, test, draft, and commit and push to main after green. Everything below waits for the owner.",
            "العمل دون مرافقة يستطيع القراءة والبناء والاختبار والصياغة، والإيداع والدفع إلى main بعد النجاح. وكل ما يلي ينتظر المالك.",
          ),
        ],
        items: [
          T("Production deploys.", "النشر إلى الإنتاج."),
          T("Publishing.", "النشر العلني."),
          T("Spending money.", "صرف المال."),
          T("Messages to a person.", "الرسائل إلى شخص."),
          T("Deleting data.", "حذف البيانات."),
          T("Changes to a model or to billing settings.", "تغيير النموذج أو إعدادات الفوترة."),
        ],
      },
      {
        head: T("Where it is checked", "أين تُفحص"),
        items: [
          T(
            "Planning: a step that matches the mandate's ask_patterns is labelled needs-owner, and plan next never picks it.",
            "التخطيط: الخطوة التي تطابق ask_patterns في التفويض تُوسم needs-owner ولا يختارها plan next أبداً.",
          ),
          T(
            "The queue: an ask that matches ask_patterns is refused before it runs, with the rule named.",
            "الطابور: يُرفض الطلب الذي يطابق ask_patterns قبل أن يعمل، مع تسمية القاعدة.",
          ),
          T(
            "Running: every gabriel run puts the mandate in the run's contract and sets KUN_MANDATE=1. The hook mandate-guard.sh then blocks any Bash command that matches blocked_commands. If the mandate cannot be read, an unattended run is blocked, not allowed.",
            "التشغيل: كل gabriel run يضع التفويض في عقد التشغيل ويضبط KUN_MANDATE=1. فيحجب الخطّاف mandate-guard.sh أي أمر Bash يطابق blocked_commands. وإن تعذّرت قراءة التفويض يُحجب التشغيل دون مرافقة ولا يُسمح به.",
          ),
          T(
            "An attended session is untouched: there the person at the keyboard is the gate.",
            "والجلسة المرافَقة لا تُمسّ: فالشخص أمام لوحة المفاتيح هو البوابة فيها.",
          ),
        ],
      },
      {
        head: T("The queue", "الطابور"),
        flow: [
          S("start", "A teammate files an ask as an issue labelled queue.", "يفتح زميل طلباً كقضية موسومة queue."),
          S("ask", "Does the author have write access to the repo?", "هل لدى كاتب الطلب صلاحية كتابة على المستودع؟", undefined, undefined, [
            B("no", "لا", [S("fail", "Refused: the queue is for the team.", "يُرفض: الطابور للفريق.")]),
            B("yes", "نعم", [S("step", "The ask is checked against ask_patterns.", "يُفحص الطلب مقابل ask_patterns.")]),
          ]),
          S("ask", "Does it match one of the six rules?", "هل يطابق إحدى القواعد الست؟", undefined, undefined, [
            B("yes", "نعم", [S("fail", "Refused, naming the rule. Only the owner may do it.", "يُرفض مع تسمية القاعدة. فهو من شأن المالك وحده.")]),
            B("no", "لا", [S("step", "Gabriel posts a fingerprint of the title and body and asks.", "ينشر جبريل بصمة للعنوان والنص ويسأل.")]),
          ]),
          S("ask", "Did the owner comment yes or «نعم» after the fingerprint, with the ask unedited?", "هل علّق المالك «yes» أو «نعم» بعد البصمة دون أن يُعدَّل الطلب؟", undefined, undefined, [
            B("no", "لا", [S("end", "It waits. Editing the title or body voids an earlier yes and Gabriel asks again.", "ينتظر. وتعديل العنوان أو النص يُبطل أي موافقة سابقة ويسأل جبريل من جديد.")]),
            B("declined", "رفض", [S("fail", "The owner declined.", "رفض المالك.")]),
            B("yes", "نعم", [S("step", "The daily cap is checked: at most 5 runs a day.", "يُفحص السقف اليومي: 5 تشغيلات يومياً على الأكثر.")]),
          ]),
          S("step", "The run starts on the lane the ask wanted, held to the build ceiling unless the yes names a lane.", "يبدأ التشغيل على المسار الذي طلبه الطلب، ومقيَّداً بسقف build ما لم يسمِّ الرد مساراً."),
          S("end", "Each run has at most 40 turns and 30 minutes, under the mandate.", "لكل تشغيل 40 دوراً و30 دقيقة على الأكثر، تحت التفويض."),
        ],
      },
      {
        head: T("The owner's yes and the lanes", "موافقة المالك والمسارات"),
        items: [
          T(
            "The yes: a comment from the owner that starts with yes or «نعم», with an optional lane word after it. It is the only approval. Yes judge also grants the judge lane.",
            "الموافقة: تعليق من المالك يبدأ بـ yes أو «نعم»، مع كلمة مسار اختيارية بعده. وهي الموافقة الوحيدة. و«yes judge» تمنح مسار judge أيضاً.",
          ),
          T(
            "Lanes: a plan cannot ask for the judge lane. Opus planning is spent only on the decompose call.",
            "المسارات: لا تستطيع الخطة طلب مسار judge. ويُصرف تخطيط opus على استدعاء التفكيك وحده.",
          ),
          T(
            "Fable: any lane that runs on a Fable model is refused, in a queue run and in a plan, because Fable runs only in attended sessions.",
            "Fable: يُرفض أي مسار يعمل بنموذج Fable، في تشغيل الطابور وفي الخطة، لأن Fable يعمل فقط في الجلسات المرافَقة.",
          ),
        ],
      },
    ],
  },
]
