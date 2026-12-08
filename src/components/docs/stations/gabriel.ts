// docs/gabriel — a station of the orderchain: the first layer, the split into steps, and the approval rule.
import type { Page } from "../config.ts"
import { B, S, T } from "./helpers.ts"

export const GABRIEL: Page[] = [
  {
    id: "order-gabriel",
    parent: "order",
    title: T("Gabriel", "جبريل"),
    lead: T(
      "Gabriel is the planner and the messenger. A small first layer reads a first message the gate left open, and Gabriel splits an ask that spans several departments into steps and holds some steps for the owner's yes.",
      "جبريل هو المخطِّط والرسول. تقرأ طبقة أولى صغيرة الرسالة الأولى التي تركتها البوابة مفتوحة، ويقسّم جبريل الطلب الذي يمتد على عدة أقسام إلى خطوات، ويحجز بعض الخطوات لموافقة المالك.",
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
            "The first layer: before any agent runs, a small model reads a first message the gate left open. It answers a greeting, names a department and a route, offers a split, or says it is not sure.",
            "الطبقة الأولى: قبل أن يعمل أي وكيل، يقرأ نموذج صغير الرسالة الأولى التي تركتها البوابة مفتوحة. فيرد على تحية، أو يسمّي قسماً ومساراً، أو يعرض تقسيماً، أو يقول إنه غير متأكد.",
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
    title: T("First layer", "الطبقة الأولى"),
    lead: T(
      "Two small models can read your first message before any agent starts: Claude Haiku 5.5 on Kun's server, and a 2B model on this computer.",
      "نموذجان صغيران يستطيعان قراءة رسالتك الأولى قبل أن يبدأ أي وكيل: Claude Haiku 5.5 على خادم كُن، ونموذج 2B على هذا الجهاز.",
    ),
    blocks: [
      {
        head: T("The path of a first message", "مسار الرسالة الأولى"),
        flow: [
          S("start", "You send the first message of a new chat", "ترسل الرسالة الأولى في محادثة جديدة", "chat/content.tsx currentFront"),
          S("ask", "Did the gate leave something open?", "هل تركت البوابة شيئاً مفتوحاً؟", "front/flow.ts gateLeftOpen", undefined, [
            B("no", "لا", [S("end", "No small model is asked. The run starts", "لا يُسأل أي نموذج صغير. ويبدأ التشغيل", "front/flow.ts frontStage")]),
            B("yes", "نعم", [S("step", "Your setting picks who reads it: Haiku 5.5, the 2B, or both", "يحدد إعدادك من يقرؤها: Haiku 5.5 أو 2B أو الاثنان", "front/choice.ts chooseSource")]),
          ]),
          S("ask", "What does it decide?", "ماذا يقرر؟", "front/flow.ts frontStage", undefined, [
            B("small talk", "حديث عابر", [S("end", "It answers, and no agent starts", "يجيب، ولا يبدأ أي وكيل")]),
            B("several jobs", "عدة مهام", [S("end", "The Split into steps card opens", "تُفتح بطاقة «قسّمها إلى خطوات»")]),
            B("not sure", "غير متأكد", [S("step", "Nothing changes", "لا يتغير شيء")]),
            B("one job", "مهمة واحدة", [S("step", "It fills in the department and the route", "يملأ القسم والمسار")]),
          ]),
          S("end", "The agent starts", "يبدأ الوكيل", "chat/trace-pure.ts traceFront"),
        ],
      },
      {
        head: T("The two models", "النموذجان"),
        items: [
          T("Haiku 5.5: Claude's small model, on Kun's server with the company key. It decides, and it also writes a short brief when your words are few or unclear.", "Haiku 5.5: نموذج Claude الصغير، على خادم كُن بمفتاح الشركة. يقرر، ويكتب أيضاً موجزاً قصيراً حين تكون كلماتك قليلة أو غير واضحة."),
          T("2B: MiniCPM5-2B, on this computer. It is a free download of about 1.6 GB. It only decides, and your message does not leave this computer for this step.", "2B: نموذج MiniCPM5-2B على هذا الجهاز. تنزيل مجاني بحجم نحو 1.6 جيجابايت. يقرر فقط، ولا تغادر رسالتك هذا الجهاز في هذه الخطوة."),
        ],
      },
      {
        head: T("Choose who reads", "اختر من يقرأ"),
        lines: [T("Settings, then General, then Quick read of my first message.", "الإعدادات، ثم عام، ثم «قراءة سريعة لرسالتي الأولى».")],
        items: [
          T("Haiku: the default.", "Haiku: الافتراضي."),
          T("This computer: the 2B alone. Haiku is never asked, and a message with several jobs skips the 2B.", "هذا الجهاز: نموذج 2B وحده. لا يُسأل Haiku أبداً، والرسالة التي فيها عدة مهام تتخطى 2B."),
          T("Both: the 2B reads first. Haiku helps when the 2B is unsure, too slow, or sees several jobs.", "الاثنان: يقرأ 2B أولاً. ويساعد Haiku حين لا يكون 2B متأكداً، أو يكون بطيئاً، أو تكون هناك عدة مهام."),
          T("Off: no small model reads it.", "إيقاف: لا يقرؤها أي نموذج صغير."),
        ],
      },
      {
        head: T("Limits", "الحدود"),
        items: [
          T("It reads only the first message of a chat that goes to Kun, up to 6,000 characters.", "لا يقرأ إلا الرسالة الأولى في محادثة موجّهة إلى كُن، وحتى 6,000 حرف."),
          T("The gate's own choice always stands. A small model only fills what is missing.", "اختيار البوابة يبقى دائماً. والنموذج الصغير يملأ الناقص فقط."),
          T("Passwords and keys are hidden before anything is sent to Haiku.", "تُخفى كلمات المرور والمفاتيح قبل إرسال أي شيء إلى Haiku."),
          T("Waiting: 12 seconds for Haiku, 20 for the 2B. If it fails, your message goes on without it.", "الانتظار: 12 ثانية لـ Haiku و20 لـ 2B. وإن فشل تمضي رسالتك بدونه."),
          T("Haiku has a shared monthly budget and 200 reads a day for each person.", "لـ Haiku ميزانية شهرية مشتركة، و200 قراءة في اليوم لكل شخص."),
          T("The 2B needs about 3 GB of free memory.", "يحتاج 2B إلى نحو 3 جيجابايت من الذاكرة الفارغة."),
          T("The folded line under an answer shows who read it and what was used. It calls this the Front layer.", "السطر المطوي تحت الإجابة يبيّن من قرأ الرسالة وما استُخدم. ويسمّيها «الطبقة الأمامية»."),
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
            "Machine chat: the first message addresses two or more departments (each scoring 2 or more in the gate), or hands parts to several people ('have marketing … and sales …', 'coordinate', «نسّق»). A link under the first answer opens the card. The first layer can also open it in place of a run.",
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
