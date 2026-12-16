// docs/gate — a station of the orderchain, and its four children.
import type { Page } from "../config.ts"
import { B, C, R, S, T } from "./helpers.ts"
import { GATE_RECORD } from "./gate-record.ts"
import { GATE_ROUTE } from "./gate-route.ts"
import { GATE_SCORE } from "./gate-score.ts"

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
          C("order-gate-lanes", "Route", "What you want, and how the run is arranged for it.", "ما تريده، وكيف يُرتَّب التشغيل له."),
          C("order-gate-fallbacks", "Route", "Where a run goes when it cannot go where it was sent.", "إلى أين يذهب التشغيل حين لا يستطيع الذهاب إلى حيث أُرسل."),
          C("order-gate-passes", "Workflow", "Every pass of a message, lit for the case you pick.", "كل خطوة تمر بها الرسالة، مضاءة للحالة التي تختارها."),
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
            B("yes", "نعم", [S("step", "A short brief is written first", "يُكتب موجز قصير أولاً", "front/stage.rs apply")]),
            B("no", "لا", [S("step", "The formula is filled with your words", "تُملأ الصيغة بكلماتك", "gate/enhance.rs enhance")]),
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
          S("start", "You type the first message of a new chat", "تكتب الرسالة الأولى في محادثة جديدة", "chat/use-composer-fields.ts hintRef"),
          S("ask", "Is the draft worth reading?", "هل تستحق المسودة أن تُقرأ؟", "intent/pure.ts worthReading", undefined, [
            B("no", "لا", [S("end", "No hint. The box shows its usual rows", "لا تلميح. يعرض المربع صفوفه المعتادة")]),
            B("yes", "نعم", [S("step", "After 150 ms without a key, the app reads the text with your picks", "بعد 150 ملّي ثانية بلا مفتاح يقرأ التطبيق النص مع اختياراتك", "intent/actions.ts intentRead")]),
          ]),
          S("ask", "Is a detail left to ask?", "هل بقي تفصيل يُسأل عنه؟", "intent/hint.ts readHint", undefined, [
            B("no", "لا", [S("end", "No hint. An optional free-text detail shows nothing either", "لا تلميح. والتفصيل النصي الحر الاختياري لا يعرض شيئاً أيضاً")]),
            B("yes", "نعم", [S("step", "Real options are found for it, three at most. Free text has only grey words", "تُوجد له خيارات حقيقية، ثلاثة على الأكثر. والنص الحر له كلمات رمادية فقط", "intent/options.rs build")]),
          ]),
          S("end", "The options show under the box, the grey words after the caret", "تظهر الخيارات تحت المربع والكلمات الرمادية بعد المؤشر", "chat/composer-shown.ts intentShown"),
        ],
      },
      {
        head: T("What you do with them", "ما تفعله بها"),
        flow: [
          S("start", "The options show under the box", "تظهر الخيارات تحت المربع"),
          S("ask", "What do you do?", "ماذا تفعل؟", undefined, undefined, [
            B("pick a row", "تختار صفاً", [S("step", "Its words go into the text and are remembered for this message", "تدخل كلماته في النص ويتذكره المربع لهذه الرسالة", "chat/composer-options.ts pickOption")]),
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
  ...GATE_SCORE,
  ...GATE_ROUTE,
  ...GATE_RECORD,
]
