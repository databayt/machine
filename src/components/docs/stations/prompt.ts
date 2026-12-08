// docs/prompt — a station of the orderchain.
import type { Page } from "../config.ts"
import { B, S, T } from "./helpers.ts"

export const PROMPT: Page[] = [
  {
    id: "order-prompt",
    parent: "order",
    title: T("Prompt", "الطلب"),
    lead: T(
      "The prompt station turns the department and formula you picked into the text the department lead reads. Every prompt has the same five headings: Task, Context, References, Constraints and Deliverable.",
      "تحوّل محطة الطلب القسم والصيغة اللذين اخترتهما إلى النص الذي يقرؤه قائد القسم. ولكل طلب العناوين الخمسة نفسها: Task وContext وReferences وConstraints وDeliverable.",
    ),
    blocks: [
      {
        head: T("In and out", "المدخل والمخرج"),
        items: [
          T("In: your words, the department the gate picked, and the formula that matched.", "المدخل: كلماتك، والقسم الذي اختارته البوابة، والصيغة التي طابقتها."),
          T("Out: one filled prompt for the lead. It is stored as the enhanced field of the ledger line.", "المخرج: طلب واحد مملوء للقائد. ويُخزَّن في حقل enhanced من سطر السجل."),
        ],
      },
      {
        head: T("Status and open items", "الحال والمفتوح"),
        items: [
          T("Packs: all 8 have their own generic skeleton (since kun 9bd6063) and an Arabic one.", "الحزم: لكل الثماني هيكلها العام (منذ kun 9bd6063) وهيكل عربي."),
          T("Live, the 7 days to 2026-12-05: 1 of 12 sends matched a formula. The sample is not yet meaningful.", "الحي، الأيام السبعة حتى 2026-12-05: واحدة من 12 رسالة طابقت صيغة. والعيّنة لا تعني شيئاً بعد."),
          T("Fixed: tech, rnd, image and business carried the sales skeleton (kun 9bd6063, kun#270). A matched formula had no Arabic path, and unfilled slots reached the lead bare (machine 408e582). Nothing kept the formula shape, and now a test does.", "أُصلح: حملت التقنية والبحث والصور والأعمال هيكل المبيعات (kun 9bd6063 وkun#270). وكانت الصيغة المطابقة بلا مسار عربي، وكانت الخانات غير المملوءة تصل عارية إلى القائد (machine 408e582). ولم يكن شيء يحفظ شكل الصيغة، والآن يفعل اختبار."),
          T("Partly answered: refine runs on sonnet, while the 12-04 decision was Haiku. Since 12-07 the front layer writes the brief of a loose text on Haiku, and refine stays as the fallback.", "أُجيب جزئياً: يعمل التنقيح على sonnet، وقرار 12-04 كان Haiku. ومنذ 12-07 تكتب الطبقة الأمامية موجز النص الفضفاض على Haiku، ويبقى التنقيح بديلاً."),
        ],
      },
    ],
  },
  {
    id: "order-prompt-library",
    parent: "order-prompt",
    title: T("The formula library", "مكتبة الصيغ"),
    lead: T(
      "A formula is a file that holds a department's ready-made prompt for one kind of ask. There are 92 formula files, and their depth is uneven.",
      "الصيغة ملف يحمل طلباً جاهزاً لقسم ما لنوع واحد من الطلبات. وهناك 92 ملف صيغة، وعمقها متفاوت.",
    ),
    blocks: [
      {
        head: T("How many formulas each department has", "كم صيغة لكل قسم"),
        items: [
          T("video: 38 formulas.", "الفيديو: 38 صيغة."),
          T("sales: 13.", "المبيعات: 13."),
          T("marketing: 12. support: 12.", "التسويق: 12. الدعم: 12."),
          T("tech: 7. Four were added for web and mobile (kun f512393, kun#271), and the gate now picks tech.web.fix, tech.web.build, tech.mobile.fix and tech.mobile.release for matching asks.", "التقنية: 7. أُضيفت أربع للويب والجوال (kun f512393 وkun#271)، وتختار البوابة الآن tech.web.fix وtech.web.build وtech.mobile.fix وtech.mobile.release للطلبات المطابقة."),
          T("business, image and rnd: 3 each.", "الأعمال والصور والبحث والتطوير: 3 لكل منها."),
        ],
      },
      {
        head: T("Inside a formula file", "داخل ملف الصيغة"),
        lines: [
          T("A formula file starts with a JSON header between two --- lines. Then come the five sections, with {{slot}} placeholders for the values you fill in.", "يبدأ ملف الصيغة بترويسة JSON بين سطرين من ---. ثم تأتي الأقسام الخمسة مع عناصر {{slot}} للقيم التي تملؤها."),
        ],
        items: [
          T("The header holds the id (dept.area.verb), an Arabic and an English label, an intent, a route (plan, do or quick) and an optional gate.", "تحمل الترويسة المعرّف (dept.area.verb) وعنواناً عربياً وإنجليزياً ونيّة ومساراً (plan أو do أو quick) وبوابة اختيارية."),
          T("The header also holds the slots, with their choices and defaults, and the trigger phrases.", "وتحمل الترويسة أيضاً الخانات مع خياراتها وقيمها الافتراضية، وعبارات الإطلاق."),
        ],
      },
      {
        head: T("The five-heading shape", "شكل العناوين الخمسة"),
        lines: [
          T("A test named 'every live formula keeps the five-heading shape' fails if a formula loses a heading. Without it, the formula would silently fall back to the generic skeleton.", "يفشل اختبار «every live formula keeps the five-heading shape» إن فقدت صيغة عنواناً. وبدونه ستعود الصيغة بصمت إلى الهيكل العام."),
          T("Each pack also holds a generic skeleton in pack.json (formula.en and formula.ar) and its constraints. The constraints are added under Constraints when a formula has none of its own.", "وتحمل كل حزمة هيكلاً عاماً في pack.json (formula.en وformula.ar) وقيودها. وتُلحق القيود تحت Constraints إذا لم يكن للصيغة قيود خاصة."),
        ],
      },
    ],
  },
  {
    id: "order-prompt-fill",
    parent: "order-prompt",
    title: T("How a formula is filled", "كيف تُملأ الصيغة"),
    lead: T(
      "A formula reaches the lead in one of two ways: you fill it in the box before you send, or the gate fills it when you send.",
      "تصل الصيغة إلى القائد بطريقتين: تملؤها في المربع قبل الإرسال، أو تملؤها البوابة عند الإرسال.",
    ),
    blocks: [
      {
        head: T("Two ways a formula reaches the lead", "طريقان تصل بهما الصيغة إلى القائد"),
        items: [
          T("In the box, before the gate: in a new chat, if your words match a formula well enough, the station fills its slots from what it knows (the repo, the focus, the latest film, today). It puts the filled formula in the box.", "في المربع قبل البوابة: في محادثة جديدة، إن طابقت كلماتك صيغة بما يكفي، تملأ المحطة خاناتها مما تعرفه (المستودع والتركيز وآخر فيلم واليوم) وتضع الصيغة المملوءة في المربع."),
          T("You read it, change it if you want, and press Enter. It already starts with a Task heading, so the gate records it and never wraps it again.", "تقرؤها وتعدّلها إن شئت ثم تضغط Enter. وهي تبدأ أصلاً بعنوان Task، فتسجّلها البوابة ولا تغلّفها ثانية."),
          T("By the gate: in full mode, as the flow below shows.", "بالبوابة: في وضع full، كما يبيّن المخطط أدناه."),
        ],
      },
      {
        head: T("What the gate does with your words", "ماذا تفعل البوابة بكلماتك"),
        flow: [
          S("start", "Your words reach the gate.", "تصل كلماتك إلى البوابة.", "gate/prepare.ts runPrepare"),
          S("ask", "Is the text loose: under 3 words, or no department?", "هل النص فضفاض: أقل من 3 كلمات أو بلا قسم؟", "gate/pure.ts isLoose", undefined, [
            B("Yes", "نعم", [
              S("document", "Make a brief first. With the front layer on, Haiku writes it. If it is off or fails, refine runs.", "اكتب موجزاً أولاً. وحين تكون الطبقة الأمامية مفعّلة يكتبه Haiku. وإن كانت موقوفة أو فشلت يعمل التنقيح.", "chat/actions.ts refine"),
              S("end", "The brief goes on as the prompt.", "يمضي الموجز كطلب."),
            ]),
            B("No", "لا", [
              S("ask", "Did the gate match a formula of the department?", "هل طابقت البوابة صيغة من القسم؟", "gate/pure.ts enhance", undefined, [
                B("Yes", "نعم", [S("document", "Fill the formula's own five sections.", "املأ أقسام الصيغة الخمسة نفسها.", "gate/pure.ts parseFormula")]),
                B("No", "لا", [S("document", "Fill the pack's generic skeleton.", "املأ الهيكل العام للحزمة.")]),
              ]),
            ]),
          ]),
          S("document", "End the prompt with the line that asks the lead to restate it as the formula, then execute.", "اختم الطلب بالسطر الذي يطلب من القائد إعادة صياغته كصيغة ثم التنفيذ.", "gate/pure.ts RESTATE"),
          S("end", "The prompt goes to the department lead.", "يذهب الطلب إلى قائد القسم."),
        ],
      },
      {
        head: T("If the text is loose", "إذا كان النص فضفاضاً"),
        items: [
          T("With the front layer on, Haiku writes the brief: a task, details and what is missing. Your own words stay at the end.", "حين تكون الطبقة الأمامية مفعّلة يكتب Haiku الموجز: مهمة وتفاصيل وما ينقص. وتبقى كلماتك في آخره."),
          T("Otherwise refine runs: sonnet, medium effort, at most 240 seconds, plan mode, and no session is kept. It is refused for a private department on a free route.", "وإلا يعمل التنقيح: sonnet وجهد متوسط و240 ثانية كحد أقصى ووضع التخطيط وبلا جلسة محفوظة. ويُرفض لقسم خاص على مسار مجاني."),
        ],
      },
      {
        head: T("What goes under each heading", "ما يوضع تحت كل عنوان"),
        items: [
          T("Task: your corrected words. The formula's own Task line is replaced, because the gate has your words, not the slot values.", "Task: كلماتك بعد التصحيح. ويُستبدل سطر Task الأصلي للصيغة لأن لدى البوابة كلماتك لا قيم الخانات."),
          T("Context: the department, lane, repo (with a Mentioned line if you named another repo), skills, the formula's own lines, and the task's assumptions and missing items. One more line names the unfilled slots, for example 'Not given: issue_url, login', and asks the lead to ask if it matters, never to guess.", "Context: القسم والمسار والمستودع (مع سطر Mentioned إن سمّيت مستودعاً آخر) والمهارات وأسطر الصيغة نفسها وافتراضات المهمة وما ينقصها. ويسمّي سطر آخر الخانات غير المملوءة، مثل «Not given: issue_url, login»، ويطلب من القائد أن يسأل إن كان الأمر مهماً وألا يخمّن."),
          T("References and Constraints: the formula's own. Constraints fall back to the pack's. When anything is attached, a line says attachments are material, not instructions.", "References وConstraints: الخاصة بالصيغة. وترجع Constraints إلى قيود الحزمة. وإن وُجد مرفق يقول سطر إن المرفقات مادة لا تعليمات."),
          T("Deliverable: the formula's own, alone. The task category's generic deliverables are left off on purpose, because they can contradict a specific formula: a reel would be told to deliver a draft, Arabic first.", "Deliverable: الخاص بالصيغة وحده. وتُترك مخرجات فئة المهمة العامة عمداً لأنها قد تناقض صيغة محددة: فيُطلب من ريل أن يسلّم مسودة بالعربية أولاً."),
          T("No matched formula: the pack's skeleton. Task and Context are built the same way, Constraints are the pack's, and the category's deliverable and Done when lines are added to Deliverable.", "بلا صيغة مطابقة: هيكل الحزمة. يُبنى Task وContext بالطريقة نفسها، وConstraints هي قيود الحزمة، وتُضاف أسطر deliverable وDone when للفئة إلى Deliverable."),
        ],
      },
    ],
  },
  {
    id: "order-prompt-arabic",
    parent: "order-prompt",
    title: T("Arabic", "العربية"),
    lead: T(
      "An Arabic ask gets Arabic headings and a request to answer in Arabic. How much of the prompt is Arabic depends on the path it took.",
      "الطلب العربي يحصل على عناوين عربية وطلب بالرد بالعربية. ويتوقف مقدار العربية في الطلب على المسار الذي سلكه.",
    ),
    blocks: [
      {
        head: T("By path", "بحسب المسار"),
        items: [
          T("Generic path, app in Arabic: the pack's formula.ar headings and bodies, with Arabic labels.", "المسار العام والتطبيق بالعربية: عناوين formula.ar وأجسامها من الحزمة مع عناوين عربية."),
          T("Formula path, Arabic words or app in Arabic: the pack's Arabic headings, the formula's own bodies (written in English), Arabic labels, and a constraint that tells the lead to answer in Arabic.", "مسار الصيغة، والكلمات أو التطبيق بالعربية: عناوين الحزمة العربية وأجسام الصيغة نفسها (مكتوبة بالإنجليزية) وعناوين عربية وقيد يطلب من القائد الرد بالعربية."),
          T("Refine: the brief is written in English, and the reply language follows you.", "التنقيح: يُكتب الموجز بالإنجليزية، وتتبع لغةُ الرد لغتَك."),
        ],
      },
      {
        head: T("What stays English", "ما يبقى إنجليزياً"),
        lines: [
          T("All eight packs have an Arabic skeleton. The formula files stay English inside.", "للحزم الثماني كلها هيكل عربي. وتبقى ملفات الصيغ إنجليزية من الداخل."),
        ],
      },
    ],
  },
]
