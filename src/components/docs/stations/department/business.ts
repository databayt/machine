// docs/stations/department/business — the Business folder: its two parts and their ready requests.
// Written from kun/departments/business/pack.json and its formulas.
import type { Page } from "../../config.ts"
import { B, C, ready, S, T } from "../helpers.ts"

const ID = "order-department-business"

export const BUSINESS: Page[] = [
  {
    id: ID,
    parent: "order-department",
    title: T("Business", "الأعمال"),
    lead: T("Business is the CEO desk: it sets the week, decides with the canon, prices and proposes.", "الأعمال هي مكتب الرئيس التنفيذي: تحدد أسبوع العمل وتقرر بالاعتماد على المرجع وتسعّر وتقترح."),
    blocks: [
      {
        head: T("Inside Business", "داخل الأعمال"),
        cards: [
          C(`${ID}-vision`, "Eye", "What next, costs and contracts.", "ماذا بعد، والمصروفات والعقود."),
          C(`${ID}-rhythm`, "CalendarDays", "Work orders, new teammates and the weekly beat.", "أوامر العمل والأعضاء الجدد وإيقاع الأسبوع."),
          C(`${ID}-finance`, "Banknote", "Costs, plan usage and the month's close.", "التكاليف واستهلاك الخطة وإقفال الشهر."),
        ],
      },
      {
        head: T("Always true here", "ما يسري هنا دائماً"),
        items: [
          T("Cash flow first: when two options tie, the one closer to revenue wins.", "التدفق النقدي أولاً: حين يتعادل خياران يفوز الأقرب إلى الإيراد."),
          T("Prices come only from the approved pricing. Never an invented tier or discount: a change is a decision.", "الأسعار من التسعير المعتمد فقط. لا شريحة ولا خصم من عندنا: والتغيير قرار."),
          T("A strategy or hiring call brings one book from the canon and one operating move, grounded in a principle.", "قرار الاستراتيجية أو التوظيف يأتي بكتاب واحد من المرجع وخطوة تشغيلية واحدة مبنية على مبدأ."),
          T("Nothing is sent in the company's name without the owner's explicit yes.", "لا يُرسل شيء باسم الشركة دون موافقة صريحة من المالك."),
        ],
      },
      {
        head: T("Where it works", "أين يعمل"),
        items: [T("Repo: kun.", "المستودع: kun."), T("Its data is private: only Claude, with your own sign-in.", "بياناته خاصة: Claude وحده، وبتسجيل دخولك أنت.")],
      },
    ],
  },
  {
    id: `${ID}-vision`,
    parent: ID,
    title: T("Vision", "الرؤية"),
    lead: T("Vision looks at the whole company: what next, the money, the contracts and the strategy. Business opens on this part.", "الرؤية تنظر إلى الشركة كلها: ماذا بعد، والمال، والعقود، والاستراتيجية. وتفتح الأعمال على هذا الجزء."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-vision-brief`, "Compass", "The one next action for the company.", "الخطوة التالية الواحدة للشركة."),
          C(`${ID}-vision-plan`, "Briefcase", "Plan a week, a decision or a price.", "خطّط أسبوعاً أو قراراً أو سعراً."),
          C(`${ID}-vision-cost`, "Coins", "Where the money goes, and what to cut.", "أين يذهب المال، وماذا نقطع."),
          C(`${ID}-vision-contract`, "FileSignature", "A first draft of a contract.", "مسودة أولى لعقد."),
        ],
      },
    ],
  },
  ready(`${ID}-vision`, "brief", T("What next?", "ماذا بعد؟"), T("For when you need the one next action at company level.", "حين تحتاج الخطوة التالية الواحدة على مستوى الشركة."), {
    flow: [
      S("start", "You ask what to do next", "تسأل ماذا تعمل بعد"),
      S("step", "It reads the state of the company", "يقرأ حالة الشركة"),
      S("step", "It picks the one action that moves cash flow", "يختار الخطوة الواحدة التي تحرّك التدفق النقدي"),
      S("end", "A five-line brief and the next action, with the reason", "موجز من خمسة أسطر والخطوة التالية، مع السبب"),
    ],
    say: [T("“What should I do next?”", "«ماذا أعمل بعد؟»"), T("“Brief me”", "«لخّص لي»")],
    needs: [T("Nothing. The repo is kun if you do not choose.", "لا شيء. والمستودع kun إن لم تختر.")],
    rules: [
      T("It only reads: it recommends and decides nothing.", "يقرأ فقط: يوصي ولا يقرر شيئاً."),
      T("One action, tied to the number of paying schools.", "خطوة واحدة، مرتبطة بعدد المدارس المشتركة."),
    ],
  }),
  ready(`${ID}-vision`, "plan", T("Plan a job", "خطّط لمهمة"), T("For new desk work. You get a plan first, and nothing changes until you agree.", "لعمل مكتبي جديد. تصلك خطة أولاً، ولا يتغير شيء حتى توافق."), {
    flow: [
      S("start", "You pick the kind: week, decision, price or premortem", "تختار النوع: أسبوع أو قرار أو سعر أو تصوّر الفشل"),
      S("step", "It reads what it needs and changes nothing", "يقرأ ما يحتاجه ولا يغيّر شيئاً"),
      S("step", "It asks you three questions at most", "يسألك ثلاثة أسئلة على الأكثر"),
      S("step", "It writes a short plan, with every action that needs your yes", "يكتب خطة قصيرة، فيها كل فعل يحتاج موافقتك"),
      S("end", "It asks whether to start, and waits", "يسأل هل يبدأ، وينتظر"),
    ],
    say: [T("“Plan the week”", "«خطة الأسبوع»"), T("“Price for a school”", "«سعّر مدرسة»")],
    needs: [T("The kind of job.", "نوع المهمة."), T("What it is about, if you like.", "موضوعها، إن أردت."), T("The repo, kun if you do not choose.", "المستودع، وهو kun إن لم تختر.")],
    rules: [
      T("Plan only: nothing is written to the journal or the customer list yet.", "خطة فقط: لا يُكتب شيء في السجل أو قائمة العملاء بعد."),
      T("It names the paying-school number the work moves. If it moves none, it says so.", "يسمّي رقم المدارس المشتركة الذي يحرّكه العمل. وإن لم يحرّك شيئاً يقول ذلك."),
      T("The plan is in the reply, not in a file.", "الخطة في الرد، لا في ملف."),
    ],
  }),
  ready(`${ID}-vision`, "cost", T("Review the costs", "راجع المصروفات"), T("For a look at the spend across infra, tools and the plan.", "لنظرة على المصروفات في البنية والأدوات والاشتراك."), {
    flow: [
      S("start", "You choose the week or the month", "تختار الأسبوع أو الشهر"),
      S("step", "It reads the spend on infra, tools and the Anthropic plan", "يقرأ المصروفات على البنية والأدوات واشتراك Anthropic"),
      S("step", "It marks each item keep or cut, with its source", "يعلّم كل بند: أبقِ أو اقطع، مع مصدره"),
      S("end", "A short table and the one change worth making, with its saving", "جدول قصير والتغيير الواحد الجدير بالعمل، مع توفيره"),
    ],
    say: [T("“Review the costs”", "«راجع المصروفات»"), T("“Where does the money go?”", "«أين يذهب المال؟»")],
    needs: [T("The period: week or month. Month if you do not choose.", "الفترة: أسبوع أو شهر. وشهر إن لم تختر.")],
    rules: [
      T("It only reads: it cancels and buys nothing.", "يقرأ فقط: لا يلغي ولا يشتري شيئاً."),
      T("The plan stays subscription-only: no new paid usage or API key without a recorded decision.", "تبقى الخطة اشتراكاً فقط: لا استخدام مدفوعاً ولا مفتاح API جديداً دون قرار مسجّل."),
      T("Every number names its source.", "كل رقم يسمّي مصدره."),
    ],
  }),
  ready(`${ID}-vision`, "contract", T("Draft a contract", "اكتب مسودة عقد"), T("For a first draft of a contract with a school, a sales rep or a vendor.", "لمسودة أولى لعقد مع مدرسة أو مندوب مبيعات أو مورّد."), {
    flow: [
      S("start", "You say who the contract is with, and which kind", "تقول مع من العقد، وأي نوع"),
      S("step", "It takes the approved terms and price", "يأخذ الشروط والسعر المعتمدين"),
      S("step", "It writes the draft in Arabic, with an English mirror", "يكتب المسودة بالعربية، مع نسخة إنجليزية"),
      S("end", "The draft, every open point marked, and the approval still needed", "المسودة، وكل نقطة مفتوحة معلّمة، والموافقة المطلوبة بعد"),
    ],
    say: [T("“Draft a contract”", "«اكتب مسودة عقد»"), T("“A contract for a school”", "«عقد لمدرسة»")],
    needs: [T("Who it is with.", "مع من هو."), T("The kind: school, sales rep, vendor or other. School if you do not choose.", "النوع: مدرسة أو مندوب مبيعات أو مورّد أو غيره. ومدرسة إن لم تختر.")],
    rules: [
      T("Terms and prices come only from approved sources. No invented clause, discount or date.", "الشروط والأسعار من مصادر معتمدة فقط. لا بند ولا خصم ولا تاريخ مختلَق."),
      T("A draft only: signing and sending wait for the owner.", "مسودة فقط: التوقيع والإرسال ينتظران المالك."),
      T("A change to the terms themselves is a decision first.", "تغيير الشروط نفسها قرار أولاً."),
    ],
  }),
  {
    id: `${ID}-rhythm`,
    parent: ID,
    title: T("Rhythm", "الإيقاع"),
    lead: T("Rhythm keeps the team moving: the work orders given to you, new teammates and the weekly beat.", "الإيقاع يُبقي الفريق متحركاً: أوامر العمل المسندة إليك، والأعضاء الجدد، وإيقاع الأسبوع."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-rhythm-pickup`, "Inbox", "Do a work order given to you.", "نفّذ أمر عمل أُسند إليك."),
          C(`${ID}-rhythm-onboard`, "Users", "Bring a new teammate in.", "أدخل عضواً جديداً إلى الفريق."),
        ],
      },
    ],
  },
  ready(`${ID}-rhythm`, "pickup", T("My work order", "أمر عملي"), T("For a business work order on GitHub that is assigned to you.", "لأمر عمل في الأعمال على GitHub أُسند إليك."), {
    flow: [
      S("start", "You give the link of the order", "تعطي رابط الأمر"),
      S("step", "It reads the order and claims it", "يقرأ الأمر ويستلمه"),
      S("step", "It does the work and checks it", "ينجز العمل ويفحصه"),
      S("end", "It replies on the issue: what is done, where it stands, what is left", "يرد على القضية: ما تم وأين وصل وما بقي"),
    ],
    say: [T("“Start my business order”", "«ابدأ طلب الأعمال»"), T("“My desk task”", "«مهمة المكتب»")],
    needs: [T("The link of the issue.", "رابط القضية.")],
    rules: [
      T("It does only what the order says. If it is blocked, it says so on the issue.", "ينفّذ ما يقوله الأمر فقط. وإن تعذّر العمل يقول ذلك على القضية."),
      T("Nothing reaches a person without the owner's yes.", "لا يصل شيء إلى شخص دون موافقة المالك."),
    ],
  }),
  ready(`${ID}-rhythm`, "onboard", T("Onboard a teammate", "أدخل عضواً جديداً"), T("For a new teammate who needs access and a ready machine.", "لعضو جديد يحتاج صلاحيات وجهازاً جاهزاً."), {
    flow: [
      S("start", "You give the teammate's login", "تعطي اسم دخول العضو"),
      S("step", "It records the request, and a lead approves it", "يسجّل الطلب، ويعتمده مسؤول"),
      S("step", "It runs the approved errands: GitHub, CRM seat, alias, Slack", "ينفّذ المهام المعتمدة: GitHub ومقعد CRM وعنوان بريد وSlack"),
      S("step", "It checks that the teammate's machine is ready", "يتحقق أن جهاز العضو جاهز"),
      S("end", "A checklist: each errand done, failed or waiting on a person", "قائمة: كل مهمة منجزة أو فاشلة أو تنتظر شخصاً"),
    ],
    say: [T("“Onboard a teammate”", "«أدخل عضواً جديداً»"), T("“Give them access”", "«امنحه الصلاحيات»")],
    needs: [T("The teammate's login: the part before @databayt.org.", "اسم دخول العضو: ما قبل @databayt.org.")],
    rules: [
      T("A lead approves each request before any errand runs.", "يعتمد مسؤول كل طلب قبل أي مهمة."),
      T("Keys and passwords never go into an issue or a chat.", "لا مفاتيح ولا كلمات مرور في قضية أو محادثة."),
      T("A step that needs the person, such as a code, is handed to them, never worked around.", "الخطوة التي تحتاج الشخص، كرمز تحقق، تُسلَّم له ولا يُلتف عليها."),
    ],
  }),
  {
    id: `${ID}-finance`,
    parent: ID,
    title: T("Finance", "المالية"),
    lead: T("Finance keeps the company solvent: its costs, its cash and its runway, read onto one page each month.", "المالية تُبقي الشركة قادرة على الوفاء بالتزاماتها: تكاليفها ونقدها ومدّتها المتبقية، في صفحة واحدة كل شهر."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-finance-cost`, "Coins", "Where the money goes, and the one change worth making.", "أين يذهب المال، والتغيير الواحد الجدير بالعمل."),
          C(`${ID}-finance-usage`, "Gauge", "Token and plan usage against the plan.", "استهلاك التوكن والخطة مقابل الاشتراك."),
          C(`${ID}-finance-close`, "Receipt", "Close a month: costs, collected cash and runway.", "أقفل شهراً: التكاليف والنقد المحصَّل والمدّة المتبقية."),
        ],
      },
      {
        head: T("How to reach it", "كيف تصل إليه"),
        items: [
          T("Finance is an ordinary word, so it is reached by address only: “finance” alone, or “finance: close May”. Its own phrases, such as “month close”, work anywhere.", "المالية كلمة عادية، فلا تُستدعى إلا بالعنوان: «المالية» وحدها، أو «المالية، أقفل الشهر». وعباراتها الخاصة، مثل «إقفال الشهر»، تعمل من أي مكان."),
        ],
      },
      {
        head: T("Always true here", "ما يسري هنا دائماً"),
        items: [
          T("A change to the runway file waits for the founder's yes.", "تغيير ملف المدّة المتبقية ينتظر موافقة المؤسس."),
          T("Nothing is paid, bought or cancelled by a read.", "لا يُدفع شيء ولا يُشترى ولا يُلغى بالقراءة."),
          T("Money figures stay out of public places.", "الأرقام المالية لا تظهر في أماكن عامة."),
        ],
      },
    ],
  },
  ready(`${ID}-finance`, "cost", T("Review the costs", "راجع المصروفات"), T("For a look at the spend across infra, tools and the plan, with the one change worth making.", "لنظرة على المصروفات في البنية والأدوات والاشتراك، مع التغيير الواحد الجدير بالعمل."), {
    flow: [
      S("start", "You choose the week or the month", "تختار الأسبوع أو الشهر"),
      S("step", "It reads the spend on infra, tools and the Anthropic plan", "يقرأ المصروفات على البنية والأدوات واشتراك Anthropic"),
      S("step", "It marks each line keep or cut, with its source", "يعلّم كل بند: أبقِ أو اقطع، مع مصدره"),
      S("end", "A short table and the one change worth making, with its saving", "جدول قصير والتغيير الواحد الجدير بالعمل، مع توفيره"),
    ],
    say: [T("“Review the costs”", "«راجع المصروفات»"), T("“Where does the money go?”", "«أين تذهب الأموال؟»"), T("“Burn check”", "«فحص الحرق»")],
    needs: [T("The period: week or month. Month if you do not choose.", "الفترة: أسبوع أو شهر. وشهر إن لم تختر.")],
    rules: [
      T("It only reads: it cancels and buys nothing.", "يقرأ فقط: لا يلغي ولا يشتري شيئاً."),
      T("The plan stays subscription-only: no new paid usage or API key without a recorded decision.", "تبقى الخطة اشتراكاً فقط: لا استخدام مدفوعاً ولا مفتاح API جديداً دون قرار مسجّل."),
      T("Every number names its source.", "كل رقم يسمّي مصدره."),
    ],
  }),
  ready(`${ID}-finance`, "usage", T("Read plan usage", "اقرأ استهلاك الخطة"), T("For token and plan usage read against the plan, to see whether it is near its limit.", "لقراءة استهلاك التوكن والخطة مقابل الاشتراك، لمعرفة هل اقترب من حدّه."),  {
    flow: [
      S("start", "You choose the window: 30 or 90 days", "تختار النافذة: ٣٠ أو ٩٠ يوماً"),
      S("step", "It reads the usage of each surface against the plan's windows", "يقرأ استهلاك كل سطح مقابل نوافذ الخطة"),
      S("step", "It marks each surface keep or trim, with its source", "يعلّم كل سطح: أبقِ أو قلّل، مع مصدره"),
      S("end", "A table and the one change worth making, with the saving in tokens", "جدول والتغيير الواحد الجدير بالعمل، مع التوفير بالتوكن"),
    ],
    say: [T("“Are we near the plan limit?”", "«هل اقتربنا من حد الخطة؟»"), T("“Plan usage report”", "«تقرير استهلاك الخطة»")],
    needs: [T("The window: 30 or 90 days. 30 if you do not choose.", "النافذة: ٣٠ أو ٩٠ يوماً. و٣٠ إن لم تختر.")],
    rules: [
      T("It only reads: a change of posture is a decision with the founder's yes.", "يقرأ فقط: وتغيير الموقف قرار بموافقة المؤسس."),
      T("There is no dollar meter: the budget is the plan's windows, one pool for every surface.", "لا عدّاد بالدولار: الميزانية هي نوافذ الخطة، وحصة واحدة لكل الأسطح."),
      T("No usage credits or API-key spend are proposed; only the capped included credits are an exception.", "لا تُقترح أرصدة استخدام ولا إنفاق على مفاتيح API؛ والاستثناء الوحيد هو الأرصدة المضمّنة المحدودة."),
      T("Every row names the script or file it came from.", "كل صف يسمّي السكربت أو الملف الذي أتى منه."),
    ],
  }),
  ready(`${ID}-finance`, "close", T("Close the month", "أقفل الشهر"), T("For the month's costs, collected cash and runway on one page.", "لوضع تكاليف الشهر والنقد المحصَّل والمدّة المتبقية في صفحة واحدة."), {
    flow: [
      S("start", "You name the month, as year and month", "تسمّي الشهر، سنة وشهراً"),
      S("step", "It reads the cost breakdown, what was collected and the runway file", "يقرأ تفصيل التكاليف وما حُصّل وملف المدّة المتبقية"),
      S("step", "It writes each figure with its file and the date of that file", "يكتب كل رقم مع ملفه وتاريخ ذلك الملف"),
      S("ask", "Did the numbers move the runway?", "هل غيّرت الأرقام المدّة المتبقية؟", undefined, undefined, [
        B("yes", "نعم", [S("step", "It proposes the update to the runway file as a diff", "يقترح تحديث ملف المدّة المتبقية كفرق"), S("end", "It stops until the founder says yes", "يتوقف حتى يوافق المؤسس")]),
        B("no", "لا", [S("end", "The page, with each missing figure marked UNMEASURED", "الصفحة، وكل رقم ناقص معلَّم «غير مقاس»")]),
      ]),
    ],
    say: [T("“Close the month”", "«أقفل الشهر»"), T("“Month-end numbers”", "«أرقام نهاية الشهر»")],
    needs: [T("The month to close, as year and month.", "الشهر المراد إقفاله، سنة وشهراً.")],
    rules: [
      T("A missing or stale figure is marked UNMEASURED with the file that should hold it. Never an estimate.", "الرقم الناقص أو القديم يُعلَّم «غير مقاس» مع الملف الذي يجب أن يحمله. ولا تقدير أبداً."),
      T("Invoices due in 30 days stay UNMEASURED until an invoice file exists.", "الفواتير المستحقة خلال ٣٠ يوماً تبقى «غير مقاسة» حتى يوجد ملف للفواتير."),
      T("It only reads: the runway file changes only on the founder's yes.", "يقرأ فقط: وملف المدّة المتبقية لا يتغير إلا بموافقة المؤسس."),
      T("Amounts, bank details and salaries stay out of public places.", "المبالغ والتفاصيل المصرفية والرواتب خارج الأماكن العامة."),
      T("Collecting one school's instalment is Payments, in Sales: this page only reads what was collected.", "تحصيل قسط مدرسة واحدة من شأن المدفوعات في المبيعات: وهذه الصفحة تقرأ ما حُصّل فقط."),
    ],
  }),
]
