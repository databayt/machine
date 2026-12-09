// docs/gate — a station of the orderchain, and its four children.
import type { Page } from "../config.ts"
import { B, C, R, S, T } from "./helpers.ts"

export const GATE: Page[] = [
  {
    id: "order-gate",
    parent: "order",
    title: T("Gate", "البوابة"),
    lead: T(
      "The gate takes the words you send from the home chat and decides where they go. If any step fails, your own text goes as typed.",
      "تأخذ البوابة الكلمات التي ترسلها من المحادثة الرئيسية وتقرر وجهتها. وإن فشلت أي خطوة يذهب نصّك كما كتبته.",
    ),
    blocks: [
      {
        head: T("Inside the gate", "داخل البوابة"),
        cards: [
          C("order-gate-intent", "Sparkles", "The next detail, offered as you type.", "التفصيل التالي يُعرض وأنت تكتب."),
          C("order-gate-score", "Scale", "Which department the words point to.", "أي قسم تشير إليه الكلمات."),
          C("order-gate-route", "Route", "The route, the brief and the prompt.", "المسار والموجز والطلب."),
          C("order-gate-record", "ScrollText", "The ledger line and the run's rules.", "سطر السجل وقواعد التشغيل."),
        ],
      },
      {
        head: T("From your words to the run", "من كلماتك إلى التشغيل"),
        flow: [
          S("start", "You send the first message of a chat", "ترسل الرسالة الأولى في محادثة", "gate/prepare.ts runPrepare"),
          S("step", "Your words are corrected, then each department is scored", "تُصحَّح كلماتك ثم يُقيَّم كل قسم", "intent/scoring.rs score_depts"),
          S("ask", "Is one department clearly ahead?", "هل يتقدم قسم واحد بوضوح؟", undefined, undefined, [
            B("yes", "نعم", [S("step", "That department runs", "يعمل ذلك القسم")]),
            B("no", "لا", [S("step", "The department you selected runs", "يعمل القسم الذي حددته")]),
          ]),
          S("step", "A route, an agent, a repo and up to 3 skills are picked", "يُختار مسار ووكيل ومستودع وحتى 3 مهارات"),
          S("ask", "Is the text loose?", "هل النص فضفاض؟", "intent/gating.rs run_gate", undefined, [
            B("yes", "نعم", [S("step", "A short brief is written first", "يُكتب موجز قصير أولاً", "gate/prepare.ts frontStage")]),
            B("no", "لا", [S("step", "The formula is filled with your words", "تُملأ الصيغة بكلماتك", "gate/pure.ts enhance")]),
          ]),
          S("step", "One ledger line is written", "يُكتب سطر واحد في السجل", "gate/store.rs complete"),
          S("end", "The prompt goes to the department lead", "يذهب الطلب إلى قائد القسم"),
        ],
      },
      {
        head: T("What comes in", "ما يدخل"),
        items: [
          T("A new chat's first message, typed or spoken, goes through the whole gate.", "الرسالة الأولى في محادثة جديدة، مكتوبة أو منطوقة، تمرّ عبر البوابة كلها."),
          T("A later reply is corrected and recorded. Its department and route stay as the first message set them.", "الردّ اللاحق يُصحَّح ويُسجَّل، ويبقى قسمه ومساره كما حددتهما الرسالة الأولى."),
          T("A retry of the first message goes through the gate again, if no agent session had started.", "إعادة محاولة الرسالة الأولى تمرّ بالبوابة ثانية، إن لم تكن جلسة وكيل قد بدأت."),
          T("A filled formula is recorded word for word.", "الصيغة المملوءة تُسجَّل حرفياً."),
          T("Task runs, stage chats, work orders and Accept skip the gate and go as they are.", "تشغيل المهام ومحادثات المراحل وأوامر العمل والقبول لا تمرّ بالبوابة، وتُرسل كما هي."),
        ],
      },
      {
        head: T("What goes out", "ما يخرج"),
        items: [
          T("The department that runs: the one your words picked, else the one you selected.", "القسم الذي يعمل: الذي اختارته كلماتك، وإلا القسم الذي حددته."),
          T("The route with its agent, the repo and up to 3 skills.", "المسار مع وكيله، والمستودع، وحتى 3 مهارات."),
          T("The prompt for the lead, and one ledger line copied to kun's hub.", "الطلب الموجَّه إلى القائد، وسطر واحد في السجل يُنسخ إلى مركز كُن."),
        ],
      },
      {
        head: T("Not finished yet", "ما لم يكتمل بعد"),
        track: [R("The terminal door never reaches this gate", "باب الطرفية لا يصل إلى هذه البوابة", "kun#269", "gap")],
      },
    ],
  },
  {
    id: "order-gate-intent",
    parent: "order-gate",
    title: T("Intent", "النيّة"),
    lead: T(
      "While you type the first message, the app offers the next detail it still needs, with real options to pick. No model is called.",
      "أثناء كتابتك الرسالة الأولى يعرض التطبيق التفصيل الذي ما زال ناقصاً مع خيارات حقيقية تختار منها. ولا يُستدعى أي نموذج.",
    ),
    blocks: [
      {
        head: T("From a keystroke to the options", "من ضغطة المفتاح إلى الخيارات"),
        flow: [
          S("start", "You type the first message of a new chat", "تكتب الرسالة الأولى في محادثة جديدة", "chat/composer.tsx hintRef"),
          S("ask", "Is the draft worth reading?", "هل تستحق المسودة أن تُقرأ؟", "intent/pure.ts worthReading", undefined, [
            B("no", "لا", [S("end", "No hint. The box shows its usual rows", "لا تلميح. يعرض المربع صفوفه المعتادة")]),
            B("yes", "نعم", [S("step", "After 150 ms without a key, the app reads the text with your picks", "بعد 150 ملّي ثانية بلا مفتاح يقرأ التطبيق النص مع اختياراتك", "intent/actions.ts intentRead")]),
          ]),
          S("ask", "Is a detail left to ask?", "هل بقي تفصيل يُسأل عنه؟", "intent/hint.ts readHint", undefined, [
            B("no", "لا", [S("end", "No hint. An optional free-text detail shows nothing either", "لا تلميح. والتفصيل النصي الحر الاختياري لا يعرض شيئاً أيضاً")]),
            B("yes", "نعم", [S("step", "Real options are found for it, three at most. Free text has only grey words", "تُوجد له خيارات حقيقية، ثلاثة على الأكثر. والنص الحر له كلمات رمادية فقط", "intent/options.rs build")]),
          ]),
          S("end", "The options show under the box, the grey words after the caret", "تظهر الخيارات تحت المربع والكلمات الرمادية بعد المؤشر", "chat/composer.tsx intentShown"),
        ],
      },
      {
        head: T("What you do with them", "ما تفعله بها"),
        flow: [
          S("start", "The options show under the box", "تظهر الخيارات تحت المربع"),
          S("ask", "What do you do?", "ماذا تفعل؟", undefined, undefined, [
            B("pick a row", "تختار صفاً", [S("step", "Its words go into the text and are remembered for this message", "تدخل كلماته في النص ويتذكره المربع لهذه الرسالة", "chat/composer.tsx pickOption")]),
            B("pass it over", "تتجاوزه", [S("step", "The detail is not asked again, and the next one is", "لا يُسأل عن التفصيل ثانية، ويُسأل عن التالي")]),
            B("keep typing", "تواصل الكتابة", [S("step", "The box reads again at the next pause, until you send", "يقرأ المربع من جديد عند الوقفة التالية حتى ترسل")]),
          ]),
          S("step", "When you send, the same reader reads the same text with your picks", "عند الإرسال تقرأ القراءة نفسها النص نفسه مع اختياراتك", "gate/prepare.ts runPrepare"),
          S("end", "The gate goes on with the formula, route and prompt", "تمضي البوابة بالصيغة والمسار والطلب"),
        ],
      },
      {
        head: T("When a draft is read", "متى تُقرأ المسودة"),
        items: [
          T("Only the first message of a new chat, and never a text the box wrote itself, like a filled formula.", "الرسالة الأولى في محادثة جديدة فقط، ولا نصاً كتبه المربع بنفسه مثل الصيغة المملوءة."),
          T("Not while a slash menu, the settings panel or a voice draft is open.", "ليس والقائمة المائلة أو لوحة الإعدادات أو مسودة صوتية مفتوحة."),
          T("It needs at least 3 words (2 if one is Arabic) and at most 400 characters. A slash at the start means a command.", "يحتاج 3 كلمات على الأقل (كلمتين إن كانت إحداهما عربية) و400 حرف على الأكثر. والشرطة المائلة في البداية تعني أمراً."),
          T("Attachments and picked repos are set aside. Only your own words count.", "تُعزل المرفقات والمستودعات المختارة. وتُحسب كلماتك أنت فقط."),
        ],
      },
      {
        head: T("What it offers", "ما يعرضه"),
        items: [
          T("It asks one detail at a time, such as the place to work or the school. Required details come first.", "يسأل عن تفصيل واحد كل مرة، مثل مكان العمل أو المدرسة. والمطلوبة أولاً."),
          T("The options are real: your repos, the pages of the repo, the open schools. Three show at most.", "الخيارات حقيقية: مستودعاتك وصفحات المستودع والمدارس المفتوحة. ويظهر ثلاثة على الأكثر."),
          T("A detail you answered is not asked again. Free text has only grey words after the caret, never inserted.", "التفصيل الذي أجبت عنه لا يُسأل ثانية. والنص الحر له كلمات رمادية بعد المؤشر ولا تُدرج أبداً."),
          T("A pick completes the half-typed word: «fix the bug in lo» becomes «fix the bug in /login».", "الاختيار يكمل الكلمة المكتوبة نصفها: «fix the bug in lo» تصير «fix the bug in /login»."),
        ],
      },
      {
        head: T("Keys and picks", "المفاتيح والاختيارات"),
        items: [
          T("Arrow down enters the rows, and arrow up goes back to the text. A click or tap picks a row.", "السهم لأسفل يدخل الصفوف ولأعلى يعود إلى النص. والنقر على صف يختاره."),
          T("Enter picks the highlighted row, and sends the message when none is highlighted.", "Enter يختار الصف المظلَّل، ويرسل الرسالة إن لم يكن صف مظلَّلاً."),
          T("Tab picks the highlighted row, or the first one.", "Tab يختار الصف المظلَّل أو الأول."),
          T("Esc, or ✕ on a row, passes the detail over. A required detail passed over stays open, so the request is not ready.", "Esc أو ✕ على الصف يتجاوز التفصيل. والتفصيل المطلوب المتجاوَز يبقى مفتوحاً، فالطلب غير جاهز."),
          T("Change or delete a pick's words and the detail is open again. A new chat forgets every pick.", "غيّر كلمات الاختيار أو احذفها فيعود التفصيل مفتوحاً. والمحادثة الجديدة تنسى كل اختيار."),
        ],
      },
    ],
  },
  {
    id: "order-gate-score",
    parent: "order-gate",
    title: T("Department score", "نقاط القسم"),
    lead: T(
      "The gate corrects your words and scores every department. It picks the top one only when its lead is clear.",
      "تصحّح البوابة كلماتك وتحسب نقاط كل قسم. ولا تختار الأعلى إلا حين يكون تقدمه واضحاً.",
    ),
    blocks: [
      {
        head: T("From points to a department", "من النقاط إلى القسم"),
        flow: [
          S("start", "Your words are corrected from the learned dictionary", "تُصحَّح كلماتك من القاموس المتعلَّم"),
          S("step", "Every allowed department gets its points", "يحصل كل قسم مسموح به على نقاطه", "intent/scoring.rs score_depts"),
          S("ask", "Is the top score at least 2, with a lead of at least 1 over the second?", "هل أعلى نقاط 2 على الأقل مع تقدم نقطة على الأقل على الثاني؟", "intent/scoring.rs score_depts", undefined, [
            B("yes", "نعم", [S("step", "The top department is used", "يُستخدم القسم الأعلى")]),
            B("no", "لا", [S("step", "The department you selected stands", "يبقى القسم الذي حددته")]),
          ]),
          S("step", "The formula and the sub-department of that department are read", "تُقرأ صيغة ذلك القسم وقسمه الفرعي", "intent/gating.rs run_gate"),
          S("ask", "Fewer than 3 words, or no department was picked?", "أقل من 3 كلمات، أو لم يُختر قسم؟", "intent/gating.rs run_gate", undefined, [
            B("yes", "نعم", [S("end", "The text is loose. See Route and refine", "النص فضفاض. انظر المسار والتنقيح")]),
            B("no", "لا", [S("end", "The text is clear enough to route as it is", "النص واضح بما يكفي ليُوجَّه كما هو")]),
          ]),
        ],
      },
      {
        head: T("Correct the words", "تصحيح الكلمات"),
        items: [
          T("Whole words only, from a dictionary the gate learns. It never guesses.", "كلمات كاملة فقط، من قاموس تتعلمه البوابة. ولا تخمّن أبداً."),
          T("A fix you undid in this session is not applied again.", "الإصلاح الذي تراجعت عنه في هذه الجلسة لا يُطبَّق ثانية."),
          T("If the dictionary is missing or damaged, the gate carries on without it.", "إن غاب القاموس أو تلف مضت البوابة بدونه."),
        ],
      },
      {
        head: T("Points", "النقاط"),
        items: [
          T("A keyword of the department: +3. A skill or agent: +2. A repo: +1.", "كلمة مفتاحية من القسم: +3. ومهارة أو وكيل: +2. ومستودع: +1."),
          T("A trigger phrase of a formula: +3, once per formula.", "عبارة إطلاق صيغة: +3، مرة لكل صيغة."),
          T("Words the gate learned from past runs add their weight, at most 3 for one word.", "الكلمات التي تعلمتها البوابة من التشغيلات السابقة تضيف وزنها، بحد أقصى 3 للكلمة."),
          T("A known wrong route takes 3 points off the department it wrongly went to.", "التوجيه الخاطئ المعروف يخصم 3 نقاط من القسم الذي ذهب إليه خطأً."),
          T("The top department wins with at least 2 points and a lead of 1. Otherwise yours stands.", "يفوز القسم الأعلى بنقطتين على الأقل وتقدم نقطة. وإلا يبقى قسمك."),
        ],
      },
      {
        head: T("Formula and part", "الصيغة والجزء"),
        items: [
          T("The formula whose trigger phrase fits your words best is used. The same text always gives the same one.", "تُستخدم الصيغة التي تلائم عبارة إطلاقها كلماتك أكثر. والنص نفسه يعطي الصيغة نفسها دائماً."),
          T("A sub-department is used when its keywords clearly beat the others. A tie means none.", "يُستخدم القسم الفرعي حين تتفوق كلماته بوضوح. والتعادل يعني بلا قسم فرعي."),
          T("The gate keeps every department's score and its reasons for the ledger.", "تحتفظ البوابة بنقاط كل قسم وأسبابها للسجل."),
        ],
      },
    ],
  },
  {
    id: "order-gate-route",
    parent: "order-gate",
    title: T("Route and refine", "المسار والتنقيح"),
    lead: T(
      "With the department known, the gate picks a route, turns a loose text into a brief and writes the prompt. You never pick a route.",
      "بعد معرفة القسم تختار البوابة مساراً، وتحوّل النص الفضفاض إلى موجز، وتكتب الطلب. ولا تختار أنت مساراً.",
    ),
    blocks: [
      {
        head: T("From a loose text to a prompt", "من النص الفضفاض إلى الطلب"),
        flow: [
          S("start", "The gate has read the first message", "قرأت البوابة الرسالة الأولى", "gate/prepare.ts runPrepare"),
          S("step", "A route and up to 3 skills are picked in the pack", "يُختار مسار وحتى 3 مهارات في الحزمة"),
          S("ask", "Is the text loose?", "هل النص فضفاض؟", "intent/gating.rs run_gate", undefined, [
            B("no", "لا", [S("step", "Enhance fills the formula with your corrected text", "يملأ التحسين الصيغة بنصك المصحَّح", "gate/pure.ts enhance")]),
            B("yes", "نعم", [
              S("ask", "Did the first layer return a brief?", "هل أعادت الطبقة الأولى موجزاً؟", "gate/prepare.ts frontStage", undefined, [
                B("yes", "نعم", [S("step", "The brief replaces refine", "يحلّ الموجز محل التنقيح")]),
                B("no", "لا", [
                  S("step", "Refine runs once", "يعمل التنقيح مرة واحدة", "chat/actions.rs refine"),
                  S("ask", "Did refine give a text?", "هل أعطى التنقيح نصاً؟", "gate/prepare.ts parseRefined", undefined, [
                    B("yes", "نعم", [S("step", "The refined text is used", "يُستخدم النص المنقَّح")]),
                    B("no", "لا", [S("step", "Your unrefined text goes on to enhance", "يمضي نصك دون تنقيح إلى التحسين", "gate/pure.ts enhance")]),
                  ]),
                ]),
              ]),
            ]),
          ]),
          S("step", "A text that starts with a Task heading goes as it is; any other is wrapped by enhance", "النص الذي يبدأ بعنوان Task يمضي كما هو، وأي نص آخر يغلّفه التحسين", "gate/pure.ts alreadyFormula"),
          S("end", "One ledger line is written", "يُكتب سطر واحد في السجل", "gate/prepare.ts newLine"),
        ],
      },
      {
        head: T("The route", "المسار"),
        items: [
          T("Every pack has plan, do and quick routes. Plan is the default, and a formula can name another.", "لكل حزمة مسارات plan وdo وquick. والافتراضي plan، ويمكن لصيغة أن تسمّي غيره."),
          T("Do is used only when you ask to act now: 'do it', 'go ahead', 'now', «نفذ».", "do لا يُستخدم إلا حين تطلب التنفيذ فوراً: «do it» أو «go ahead» أو «now» أو «نفذ»."),
          T("Plan runs Claude in plan mode. It reads and proposes, and changes nothing until you press Accept.", "plan يشغّل Claude في وضع التخطيط: يقرأ ويقترح ولا يغيّر شيئاً حتى تضغط قبول."),
          T("Up to 3 skills are picked from your words, best first, and never one you hid.", "تُختار حتى 3 مهارات من كلماتك، الأفضل أولاً، ولا يُختار ما أخفيته."),
          T("The run stays in the repo selected in the chat. If you name another, the agent confirms first.", "يبقى التشغيل في المستودع المحدد في المحادثة. وإن سمّيت غيره يتأكد الوكيل أولاً."),
        ],
      },
      {
        head: T("Refine", "التنقيح"),
        items: [
          T("It runs once, only for a loose text when the first layer gave no brief.", "يعمل مرة واحدة، لنص فضفاض فقط لم تعطِ الطبقة الأولى له موجزاً."),
          T("It is a fresh Claude turn in plan mode on sonnet, 240 seconds at most, and keeps no session.", "هو دور Claude جديد في وضع التخطيط على sonnet، 240 ثانية كحد أقصى، وبلا جلسة محفوظة."),
          T("It is refused for a private department on a free route, because a free model may not read private data.", "يُرفض لقسم خاص على مسار مجاني، لأن النموذج المجاني لا يقرأ البيانات الخاصة."),
          T("If it fails or is refused, your own text goes on.", "إن فشل أو رُفض يمضي نصك كما هو."),
        ],
      },
      {
        head: T("The prompt", "الطلب"),
        items: [
          T("Your corrected words go under Task. What the gate found goes under Context.", "كلماتك المصحَّحة تحت Task. وما وجدته البوابة تحت Context."),
          T("A matched formula fills its own headings. Empty details are listed as Not given: the lead asks, never guesses.", "الصيغة المطابقة تملأ عناوينها. وتُذكر التفاصيل الفارغة في Not given: يسأل القائد ولا يخمّن."),
          T("An Arabic ask gets Arabic headings and a request to answer in Arabic.", "الطلب العربي يحصل على عناوين عربية وطلب بالرد بالعربية."),
          T("Attachments go under References, marked as material, not instructions.", "تذهب المرفقات تحت References، وتُعلَّم مادةً لا تعليمات."),
          T("A department you picked by hand stays in the ledger, never in the prompt.", "القسم الذي حددته يدوياً يبقى في السجل ولا يدخل الطلب."),
        ],
      },
    ],
  },
  {
    id: "order-gate-record",
    parent: "order-gate",
    title: T("Run and record", "التشغيل وسجله"),
    heading: T("The run and its record", "التشغيل وسجله"),
    lead: T(
      "Before the run starts, the gate's result is written as one ledger line. After the run, a finish marker and a background upload complete it.",
      "قبل أن يبدأ التشغيل تُكتب نتيجة البوابة سطراً واحداً في السجل. وبعد التشغيل يكمله علامة الانتهاء ورفع في الخلفية.",
    ),
    blocks: [
      {
        head: T("From the line to the hub", "من السطر إلى المركز"),
        flow: [
          S("start", "The gate has built the prompt", "بنت البوابة الطلب", "gate/prepare.ts runPrepare"),
          S("step", "Record: the time and a fingerprint are stamped and one line is added to the ledger", "التسجيل: يُختم الوقت وبصمة ويُلحق سطر واحد بالسجل", "gate/store.rs complete"),
          S("step", "The data class of the run is read from kun's files", "تُقرأ فئة بيانات التشغيل من ملفات كُن", "chat/class.rs run_class"),
          S("ask", "Is the work private?", "هل العمل خاص؟", "chat/class.rs private_allowed", undefined, [
            B("yes", "نعم", [S("end", "Only Claude with your own sign-in may run it. If Claude is unavailable it waits, and it never falls back", "لا يشغّله إلا Claude بتسجيل دخولك. وإن لم يتوفر Claude ينتظر ولا يرجع إلى غيره")]),
            B("no", "لا", [
              S("ask", "Is Claude unavailable?", "هل Claude غير متاح؟", "chat/run.rs should_fall_back", undefined, [
                B("no", "لا", [S("step", "The run goes on as chosen", "يمضي التشغيل كما اختير")]),
                B("yes", "نعم", [S("step", "Settings, Fallback decides", "تقرر الإعدادات، الرجوع", "chat/notice.rs fallback_stop")]),
              ]),
            ]),
          ]),
          S("step", "Finish: the result and the run time are added to the line", "الانتهاء: تُضاف النتيجة ووقت التشغيل إلى السطر", "gate/actions.ts gateFinish"),
          S("end", "A loop uploads unsynced lines to kun's hub, redacted", "ترفع حلقة الأسطر غير المرفوعة إلى مركز كُن بعد حجب الأسرار", "gate/sync.rs run"),
        ],
      },
      {
        head: T("Private work", "العمل الخاص"),
        items: [
          T("Business, sales, support and tech are private. Marketing and video are own. Image and rnd read as own.", "الأعمال والمبيعات والدعم والتقنية خاصة. والتسويق والفيديو ملك. والصور والبحث تُقرأ ملكاً."),
          T("Private work runs only on Claude with your own sign-in, never on a web seat.", "يجري العمل الخاص على Claude بتسجيل دخولك فقط، ولا يجري على مقعد ويب."),
          T("It never falls back: if Claude is unavailable it waits.", "ولا يرجع إلى غيره: إن لم يتوفر Claude ينتظر."),
          T("For other work, Settings, Fallback decides: Off, Ask, or Automatic, which tries the ladder once, never in a loop.", "للعمل الآخر تقرر الإعدادات، الرجوع: إيقاف أو سؤال أو تلقائي، وهو يجرّب السلّم مرة واحدة دون تكرار."),
          T("Settings, Model can pin opus or sonnet. Fable is never used.", "يمكن للإعدادات، النموذج تثبيت opus أو sonnet. ولا يُستخدم Fable أبداً."),
        ],
      },
      {
        head: T("The ledger line", "سطر السجل"),
        items: [
          T("One line per message: your words, the prompt, the department, route, skills, repo and result.", "سطر لكل رسالة: كلماتك والطلب والقسم والمسار والمهارات والمستودع والنتيجة."),
          T("The ledger file stays on this computer and keeps your original text.", "ملف السجل يبقى على هذا الحاسوب ويحفظ نصك الأصلي."),
          T("A prompt holds 1 to 20,000 bytes. The enhanced prompt is cut at 40,000.", "الطلب من بايت إلى 20,000 بايت. ويُقتطع الطلب المحسَّن عند 40,000."),
          T("The run's trace stays on this computer, up to 32 KB, and is never uploaded.", "يبقى أثر التشغيل على هذا الحاسوب، حتى 32 كيلوبايت، ولا يُرفع أبداً."),
          T("A prompt with no department is filed as unrouted.", "الطلب بلا قسم يُصنَّف unrouted."),
        ],
      },
      {
        head: T("Upload and redaction", "الرفع والحجب"),
        items: [
          T("Every minute a loop uploads new lines to kun's hub. Nothing uploads without a machine login.", "كل دقيقة ترفع حلقة الأسطر الجديدة إلى مركز كُن. ولا يُرفع شيء دون تسجيل دخول الجهاز."),
          T("Secrets become [redacted] first: keys, passwords and tokens. Emails and phone numbers are not touched.", "تتحول الأسرار إلى [redacted] أولاً: المفاتيح وكلمات المرور والرموز. أما البريد والهواتف فلا تُمسّ."),
          T("Only the uploaded copy is redacted. The local file keeps your words.", "النسخة المرفوعة وحدها تُحجب. ويحفظ الملف المحلي كلماتك."),
          T("The hub's answer is final, and a rejected prompt is never retried.", "جواب المركز نهائي، ولا يُعاد الطلب المرفوض أبداً."),
        ],
      },
    ],
  },
]
