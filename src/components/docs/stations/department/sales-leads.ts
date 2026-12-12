// docs/stations/department/sales-leads: the Sales folder's Leads part with its ready requests.
import type { Page } from "../../config.ts"
import { B, C, part, ready, S, T } from "../helpers.ts"
import { ID } from "./sales-id.ts"

export const SALES_LEADS: Page[] = [
  // Leads
  {
    id: `${ID}-leads`,
    parent: ID,
    title: T("Leads", "العملاء المحتملون"),
    lead: T("Leads keeps a scored list of schools worth contacting. It closes the contact gap first, finds new schools only after, and draws the shortlist the next wave is taken from.", "هذا الجزء يحفظ قائمة مرتّبة بالدرجات لمدارس تستحق التواصل. يغلق فجوة التواصل أولاً، ولا يبحث عن مدارس جديدة إلا بعدها، ويسحب القائمة المختصرة التي تؤخذ منها الموجة القادمة."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-leads-gap`, "Gauge", "Make the schools we cannot reach reachable.", "اجعل المدارس التي لا نصلها قابلة للوصول."),
          C(`${ID}-leads-find`, "Search", "New schools worth contacting this week.", "مدارس جديدة تستحق التواصل هذا الأسبوع."),
          C(`${ID}-leads-qualify`, "BadgeCheck", "Where a school that replied stands.", "أين وصلت مدرسة ردّت علينا."),
          C(`${ID}-leads-score`, "Gauge", "How ready one lead is to be reached.", "مدى جاهزية عميل للتواصل معه."),
          C(`${ID}-leads-shortlist`, "ListChecks", "Draw the shortlist for the next wave.", "اسحب القائمة المختصرة للموجة القادمة."),
          C(`${ID}-leads-review`, "ChartColumn", "This week's two numbers for the Sunday review.", "رقما هذا الأسبوع لمراجعة الأحد."),
        ],
      },
      ...part({
        owns: [
          T("The contact-gap report: which schools we can reach, and what would make the rest reachable.", "تقرير فجوة التواصل: أي المدارس نصلها، وما الذي يجعل البقية قابلة للوصول."),
          T("Lead scores and the shortlist.", "درجات العملاء والقائمة المختصرة."),
          T("A school's CRM record before its first touch.", "سجل المدرسة في الـ CRM قبل أول تواصل معها."),
        ],
        not: [
          T("Approving and sending a wave: that is Outreach. Drawing the shortlist is here.", "اعتماد الموجة وإرسالها: ذلك في التواصل. أما سحب القائمة فهنا."),
          T("A reply and the conversation after it: Chat.", "الرد والمحادثة بعده: المحادثات."),
          T("Posted opportunities that pay us: Jobs.", "الفرص المنشورة التي تدفع لنا: الفرص."),
        ],
        numbers: [
          T("The result: shortlisted leads with a contact.", "النتيجة: عملاء في القائمة المختصرة لهم وسيلة تواصل."),
          T("The lead: the contact gap closed this week.", "المؤشر السابق: ما أُغلق من فجوة التواصل هذا الأسبوع."),
          T("Outreach sends back the reply rate per segment, to weigh the next shortlist.", "يعيد التواصل نسبة الرد لكل شريحة، لتُوزن بها القائمة التالية."),
        ],
        runs: [T("Sunday: the leads line of the weekly sales review.", "الأحد: سطر العملاء المحتملين في مراجعة المبيعات الأسبوعية.")],
        menu: [
          T("Hogwarts: Schools. Mkan: Tenants and Silent brokers. Kun: Businesses.", "هوغورتس: المدارس. مكان: المستأجرون والوسطاء الصامتون. كن: الأعمال."),
          T("Mkan jobs you can run from here: sync and clean the CRM, match homes, agencies, ask brokers for prices. Matching homes asks first, because it messages tenants.", "مهام مكان التي تشغّلها من هنا: مزامنة الـ CRM وتنظيفه، ومطابقة المنازل، والمكاتب العقارية، وسؤال الوسطاء عن الأسعار. ومطابقة المنازل تسأل أولاً لأنها تراسل المستأجرين."),
        ],
      }),
      { head: T("Where it works", "أين يعمل"), items: [T("Repos: kun, hogwarts and mkan.", "المستودعات: kun وhogwarts وmkan.")] },
    ],
  },
  ready(ID + "-leads", "gap", T("Close the contact gap", "أغلق فجوة التواصل"), T("For the schools in the CRM we cannot reach yet. It reports and proposes, and writes nothing.", "للمدارس التي في الـ CRM ولا نصلها بعد. يقرّر ويقترح ولا يكتب شيئاً."), {
    flow: [
      S("start", "You ask for the contact gap", "تطلب فجوة التواصل"),
      S("step", "It reads the census file and states its date", "يقرأ ملف الإحصاء ويذكر تاريخه"),
      S("step", "It groups the schools: reachable, a Facebook page, a website, or only a map pin", "يجمع المدارس: قابلة للوصول، أو صفحة فيسبوك، أو موقع، أو دبوس على الخريطة فقط"),
      S("step", "For each group it gives the run that would make them reachable, its yield and its cost", "لكل مجموعة يعطي التشغيل الذي يجعلها قابلة للوصول، وعائده وكلفته"),
      S("ask", "Run one that writes contacts?", "هل نشغّل واحداً يكتب جهات اتصال؟", undefined, undefined, [
        B("no", "لا", [S("end", "Nothing changes in the CRM.", "لا يتغير شيء في الـ CRM.")]),
        B("yes", "نعم", [S("step", "That run goes ahead on your yes", "يمضي ذلك التشغيل بموافقتك")]),
      ]),
      S("end", "You get the gap now, the change since last time, and the one move that closes most", "تصلك الفجوة الآن، والتغيّر منذ المرة السابقة، والخطوة التي تغلق أكثرها"),
    ],
    say: [T("“Close the contact gap”", "«أغلق فجوة التواصل»"), T("“Contact gap report”", "«تقرير فجوة التواصل»")],
    needs: [T("Nothing. It reads the census.", "لا شيء. يقرأ الإحصاء.")],
    rules: [
      T("A wave can only go to a school we can reach, so closing the gap grows the shortlist faster than finding new schools.", "الموجة لا تذهب إلا إلى مدرسة نصلها، لذا فإغلاق الفجوة ينمّي القائمة أسرع من إيجاد مدارس جديدة."),
      T("The census is run again only when the file is more than a week old.", "لا يُعاد الإحصاء إلا إذا مضى على الملف أكثر من أسبوع."),
      T("A landline counts as unreachable: WhatsApp goes to verified mobiles only.", "الهاتف الأرضي يُعدّ غير قابل للوصول: واتساب لا يذهب إلا إلى الجوالات الموثّقة."),
      T("Schools show as record numbers only.", "تظهر المدارس بأرقام السجلات فقط."),
    ],
  }),
  ready(ID + "-leads", "find", T("Find leads", "عملاء جدد"), T("For new schools worth contacting. It only reads the CRM and changes nothing.", "لمدارس جديدة تستحق التواصل. يقرأ الـ CRM فقط ولا يغيّر شيئاً."), {
    flow: [
      S("start", "You ask for new schools to contact", "تطلب مدارس جديدة للتواصل معها"),
      S("step", "It counts the schools we can reach but never messaged", "يعدّ المدارس التي نصل إليها ولم نراسلها قط"),
      S("step", "It fills the list from those first, new discovery only last", "يملأ القائمة منها أولاً، والاكتشاف الجديد في الآخر"),
      S("step", "It leaves out any school we already touched", "يستبعد كل مدرسة سبق أن تواصلنا معها"),
      S("step", "It gives each school's reason, channel and first touch", "يعطي لكل مدرسة سببها وقناتها وأول رسالة"),
      S("end", "You get the list and the one move that adds the most", "تصلك القائمة والخطوة التي تضيف أكثر"),
    ],
    say: [T("“Find leads”", "«عملاء جدد»"), T("“Which schools should we contact?”", "«مدارس نتواصل معها»")],
    needs: [T("The market, if you have a preference.", "السوق، إن كان لك تفضيل."), T("How many schools you want.", "كم مدرسة تريد.")],
    rules: [
      T("It starts from the real contact gap in the CRM, never from memory.", "يبدأ من فجوة التواصل الفعلية في الـ CRM، لا من الذاكرة."),
      T("Each school needs evidence that it fits, not a guess.", "كل مدرسة تحتاج دليلاً على ملاءمتها، لا تخميناً."),
      T("Discovery that writes to the CRM waits for your yes.", "أي اكتشاف يكتب في الـ CRM ينتظر موافقتك."),
    ],
  }),
  ready(ID + "-leads", "qualify", T("Qualify a reply", "أهّل الرد"), T("For a school that has replied. It drafts the answer and sends nothing.", "لمدرسة ردّت علينا. يصيغ الجواب ولا يرسل شيئاً."), {
    flow: [
      S("start", "You give the CRM record of the school that replied", "تعطي سجل المدرسة التي ردّت في الـ CRM"),
      S("step", "It reads the reply and the record's history", "يقرأ الرد وتاريخ السجل"),
      S("step", "It says where the school stands and what would move it on", "يقول أين وصلت المدرسة وما الذي يقدّمها"),
      S("step", "It drafts the answer in the school's language, marked not sent", "يصيغ الجواب بلغة المدرسة، ومعلَّماً بأنه لم يُرسل"),
      S("end", "It asks whether to log and send, and waits for your yes", "يسأل هل يسجّل ويرسل، وينتظر موافقتك"),
    ],
    say: [T("“Qualify the reply”", "«أهّل الرد»"), T("“Is the lead ready?”", "«هل العميل جاهز؟»")],
    needs: [T("The CRM record of the school.", "سجل المدرسة في الـ CRM.")],
    rules: [
      T("A school moves up a stage only when its reply supports it.", "ترتقي المدرسة مرحلة فقط إذا أيّدها ردّها."),
      T("A price, a discount, a date or a promise is never invented. If the school asks, it becomes a question for you.", "لا يُخترع سعر ولا خصم ولا موعد ولا وعد. وإن سألت المدرسة صار سؤالاً لك."),
      T("No contact details outside the CRM.", "لا بيانات اتصال خارج الـ CRM."),
    ],
  }),
  ready(ID + "-leads", "score", T("Score a lead", "قيّم عميلاً"), T("For how ready one lead is to be reached. It only reads the CRM.", "لمعرفة مدى جاهزية عميل للتواصل. يقرأ الـ CRM فقط."), {
    flow: [
      S("start", "You give the CRM record of the lead", "تعطي سجل العميل في الـ CRM"),
      S("step", "It reads the record's fields, notes and history", "يقرأ حقول السجل وملاحظاته وتاريخه"),
      S("step", "It scores from 0 to 100 and names the band", "يعطي درجة من 0 إلى 100 ويسمّي الفئة"),
      S("end", "You get the reasons and the one missing field that would raise it most", "تصلك الأسباب والحقل الناقص الذي سيرفعها أكثر"),
    ],
    say: [T("“Score this lead”", "«قيّم العميل»"), T("“How good is this lead?”", "«كيف هذا العميل؟»")],
    needs: [T("The CRM record of the lead.", "سجل العميل في الـ CRM.")],
    rules: [
      T("It scores only from what the CRM holds. A missing field is said to be missing.", "يقيّم مما في الـ CRM فقط. والحقل الناقص يُقال إنه ناقص."),
      T("A lead that opted out scores 0.", "عميل اختار عدم التواصل درجته صفر."),
      T("The score is written to the CRM only after your yes.", "لا تُكتب الدرجة في الـ CRM إلا بعد موافقتك."),
    ],
  }),
  ready(ID + "-leads", "shortlist", T("Draw the shortlist", "اسحب القائمة المختصرة"), T("For choosing who goes in the next wave. It proposes and moves nobody.", "لاختيار من يدخل الموجة القادمة. يقترح ولا ينقل أحداً."), {
    flow: [
      S("start", "You ask for a shortlist, with a size and a segment if you like", "تطلب قائمة مختصرة، بحجم وشريحة إن أردت"),
      S("step", "It takes leads with a verified mobile, no opt-out and no recent touch", "يأخذ العملاء بجوال موثّق ودون رفض ودون تواصل حديث"),
      S("step", "It ranks them by score", "يرتّبهم بالدرجة"),
      S("ask", "Shortlist these?", "هل نضع هؤلاء في القائمة؟", undefined, undefined, [
        B("no", "لا", [S("end", "Nothing moves.", "لا يتحرك شيء.")]),
        B("yes", "نعم", [S("step", "It moves them to the shortlisted stage in the CRM", "ينقلهم إلى مرحلة القائمة المختصرة في الـ CRM")]),
      ]),
      S("end", "You get the list as record numbers, with why each made it", "تصلك القائمة بأرقام السجلات، مع سبب دخول كل عميل"),
    ],
    say: [T("“Draw the shortlist”", "«اسحب القائمة المختصرة»"), T("“Who goes in the next wave?”", "«من يدخل الموجة القادمة؟»")],
    needs: [T("How many, if not fifty.", "كم عميلاً، إن لم يكن خمسين."), T("The segment, if not all.", "الشريحة، إن لم تكن الكل.")],
    rules: [
      T("Leads show as record numbers only.", "يظهر العملاء بأرقام السجلات فقط."),
      T("A warm school is never shortlisted. People work it.", "المدرسة الدافئة لا تدخل القائمة. يتولاها الناس."),
      T("The shortlist feeds a wave; the wave still needs its own yes.", "القائمة تغذّي موجة، والموجة تحتاج موافقتها."),
    ],
  }),
  ready(ID + "-leads", "review", T("Leads this week", "العملاء المحتملون هذا الأسبوع"), T("For the leads line of the Sunday review. It only reads.", "لسطر العملاء المحتملين في مراجعة الأحد. يقرأ فقط."), {
    flow: [
      S("start", "You ask how leads did this week", "تسأل كيف كان العملاء المحتملون هذا الأسبوع"),
      S("step", "It counts the shortlisted schools that have a verified mobile or email", "يعدّ المدارس في القائمة المختصرة التي لها جوال أو بريد موثّق"),
      S("step", "It counts the schools that became reachable since last week", "يعدّ المدارس التي صارت قابلة للوصول منذ الأسبوع الماضي"),
      S("ask", "Is each file less than a week old?", "هل عمر كل ملف أقل من أسبوع؟", undefined, undefined, [
        B("no", "لا", [S("step", "That number is marked unmeasured, with the file's date", "يُعلَّم ذلك الرقم بأنه غير مقيس، مع تاريخ الملف")]),
        B("yes", "نعم", [S("step", "Each number sits beside last week's", "يوضع كل رقم بجانب رقم الأسبوع الماضي")]),
      ]),
      S("end", "You get the two numbers, what moved them, and the one move for next week", "يصلك الرقمان، وما حرّكهما، والخطوة الواحدة للأسبوع القادم"),
    ],
    say: [T("“Leads this week”", "«العملاء المحتملون هذا الأسبوع»"), T("“Sourcing review”", "«مراجعة العملاء المحتملين»")],
    needs: [T("Nothing. It reads the census and the stage counts.", "لا شيء. يقرأ الإحصاء وأعداد المراحل.")],
    rules: [
      T("A stale file gives no number, because a stale figure reads as progress.", "الملف القديم لا يعطي رقماً، لأن الرقم القديم يُقرأ كأنه تقدّم."),
      T("The next move is named by its request: close the gap, or draw the shortlist.", "تُسمّى الخطوة التالية بطلبها: أغلق الفجوة، أو اسحب القائمة."),
      T("It changes nothing in the CRM and sends nothing.", "لا يغيّر شيئاً في الـ CRM ولا يرسل شيئاً."),
    ],
  }),
]
