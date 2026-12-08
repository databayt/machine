// docs/stations/department/sales: the Sales folder: its three parts and their ready requests.
// Written from kun/departments/sales/pack.json and its formulas.
import type { Page } from "../../config.ts"
import { B, C, ready, S, T } from "../helpers.ts"

const ID = "order-department-sales"

export const SALES: Page[] = [
  {
    id: ID,
    parent: "order-department",
    title: T("Sales", "المبيعات"),
    lead: T(
      "Sales finds schools, turns replies into customers, writes proposals and collects what is owed. Nothing is ever sent without your yes.",
      "المبيعات تجد المدارس، وتحوّل الردود إلى عملاء، وتكتب العروض، وتحصّل المستحق. ولا يُرسل شيء قبل موافقتك.",
    ),
    blocks: [
      {
        head: T("Inside Sales", "داخل المبيعات"),
        cards: [
          C(`${ID}-leads`, "UserSearch", "Find schools and work their replies.", "ابحث عن مدارس وتابع ردودها."),
          C(`${ID}-deals`, "Handshake", "Quotes, proposals and closing a deal.", "عروض الأسعار والعروض وإغلاق الصفقة."),
          C(`${ID}-payments`, "Banknote", "Who owes us, and the reminder to send.", "من عليه دفعة، وتذكير يُرسل له."),
          C(`${ID}-pitch`, "Presentation", "Pitch one product block to a lead.", "اعرض بلوكاً من المنتج على عميل محتمل."),
          C(`${ID}-pickup`, "Inbox", "Do a work order given to you.", "نفّذ أمر عمل أُسند إليك."),
        ],
      },
      {
        head: T("Always true here", "ما يسري هنا دائماً"),
        items: [
          T("A price comes only from the approved pricing. Nobody invents a price, a discount or a clause.", "السعر يأتي من التسعير المعتمد فقط. ولا أحد يخترع سعراً أو خصماً أو بنداً."),
          T(
            "Nothing reaches a school outside an approved wave. One yes covers a wave's schools and its exact messages. Replies, later touches and anything off the template wait for a person.",
            "لا يصل شيء إلى مدرسة خارج موجة معتمدة. موافقة واحدة تشمل مدارس الموجة ونصوص رسائلها كما هي. أما الردود والمحاولات اللاحقة وكل ما يخرج عن القالب فينتظر شخصاً.",
          ),
          T("Every contact is logged in the CRM. Nothing lives only in the chat.", "كل تواصل يُسجَّل في الـ CRM. ولا يبقى شيء في المحادثة وحدها."),
          T("No contact details or personal data outside the CRM. A note or an issue carries the record number only.", "لا بيانات اتصال ولا بيانات شخصية خارج الـ CRM. والملاحظة أو القضية تحمل رقم السجل فقط."),
        ],
      },
      {
        head: T("Where it works", "أين يعمل"),
        items: [
          T("Repos: kun, hogwarts and mkan.", "المستودعات: kun وhogwarts وmkan."),
          T("Its data is private: only Claude, with your own sign-in.", "بياناته خاصة: Claude وحده، وبتسجيل دخولك أنت."),
        ],
      },
    ],
  },

  // Leads
  {
    id: `${ID}-leads`,
    parent: ID,
    title: T("Leads", "العملاء المحتملون"),
    lead: T("Leads finds schools worth contacting and handles what comes back: replies, follow-ups and waves.", "هذا الجزء يجد المدارس الجديرة بالتواصل ويتولى ما يعود منها: الردود والمتابعات والموجات."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-leads-find`, "Search", "New schools worth contacting this week.", "مدارس جديدة تستحق التواصل هذا الأسبوع."),
          C(`${ID}-leads-qualify`, "BadgeCheck", "Where a school that replied stands.", "أين وصلت مدرسة ردّت علينا."),
          C(`${ID}-leads-reply`, "MessageSquareReply", "Record a reply in the CRM.", "سجّل رداً في الـ CRM."),
          C(`${ID}-leads-followup`, "PhoneCall", "Who to follow up today.", "من نتابع اليوم."),
          C(`${ID}-leads-why`, "Gauge", "Why the funnel is slow.", "لماذا يتباطأ القمع."),
          C(`${ID}-leads-wave`, "CheckCheck", "Review and approve the next wave.", "راجع الموجة القادمة واعتمدها."),
        ],
      },
      { head: T("Where it works", "أين يعمل"), items: [T("Repos: kun, hogwarts and mkan.", "المستودعات: kun وhogwarts وmkan.")] },
    ],
  },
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
  ready(ID + "-leads", "reply", T("Log a reply", "سجّل رداً"), T("For a school that answered. Nothing about it should live only in the chat.", "لمدرسة أجابت. لا ينبغي أن يبقى شيء منه في المحادثة وحدها."), {
    flow: [
      S("start", "You give the school's record and what it said", "تعطي سجل المدرسة وما قالته"),
      S("step", "It shows what it would write, before writing", "يعرض ما سيكتبه قبل أن يكتب"),
      S("step", "It writes the reply, its date and its channel in the CRM", "يكتب الرد وتاريخه وقناته في الـ CRM"),
      S("step", "It sets the next step with a date, within two days", "يضع الخطوة التالية بتاريخ، خلال يومين"),
      S("end", "You get one line, and a draft answer marked not sent", "يصلك سطر واحد، وجواب مصاغ لم يُرسل"),
    ],
    say: [T("“The school replied”", "«ردّت المدرسة»"), T("“Log the reply”", "«سجّل الرد»")],
    needs: [T("The CRM record of the school.", "سجل المدرسة في الـ CRM."), T("The channel and what the school said.", "القناة وما قالته المدرسة.")],
    rules: [
      T("The stage moves up only when the reply supports it. Otherwise it stays, with the reason.", "تتقدم المرحلة فقط إذا أيّدها الرد. وإلا بقيت كما هي مع السبب."),
      T("A reply pauses the schedule of touches.", "الرد يوقف جدول المحاولات."),
      T("The note holds no contact details or personal data.", "الملاحظة لا تحمل بيانات اتصال ولا بيانات شخصية."),
      T("It never answers the school. The answer is a draft for you.", "لا يجيب المدرسة أبداً. الجواب مسودة لك."),
    ],
  }),
  ready(ID + "-leads", "followup", T("Who to follow up", "من أتابع اليوم؟"), T("For deciding who to follow up today. It reads and ranks, and sends nothing.", "لتقرر من تتابع اليوم. يقرأ ويرتّب ولا يرسل شيئاً."), {
    flow: [
      S("start", "You ask who to follow up today", "تسأل من تتابع اليوم"),
      S("step", "It reads each lead's stage, last touch and next follow-up date", "يقرأ مرحلة كل عميل وآخر تواصل وموعد المتابعة"),
      S("step", "It ranks: replied and waiting first, then those due", "يرتّب: من ردّ وينتظر أولاً، ثم من حان موعده"),
      S("step", "It writes one line to say to each, Arabic first", "يكتب لكل عميل سطراً يقال له، بالعربية أولاً"),
      S("end", "You get the table and the biggest stall, and it asks whether to draft", "يصلك الجدول وأكبر تعطّل، ويسأل هل يصوغ المسودات"),
    ],
    say: [T("“Who should I follow up?”", "«من أتابع اليوم؟»"), T("“Stalled leads”", "«العملاء المتأخرين»")],
    needs: [T("Nothing. It reads the CRM.", "لا شيء. يقرأ الـ CRM.")],
    rules: [
      T("A reply left unanswered for more than two days comes first.", "رد بقي دون جواب أكثر من يومين يأتي أولاً."),
      T("A lead that has not replied gets no extra touch outside the schedule. After four touches it is dormant.", "عميل لم يرد لا يُراسَل خارج الجدول. وبعد أربع محاولات يصبح خاملاً."),
      T("WhatsApp goes only to a verified mobile number.", "واتساب لا يذهب إلا إلى رقم جوال موثّق."),
      T("It sends, schedules and edits nothing.", "لا يرسل ولا يجدول ولا يعدّل شيئاً."),
    ],
  }),
  ready(ID + "-leads", "why", T("Why is it slow?", "لماذا التباطؤ؟"), T("For finding where the funnel is stuck. It only reads the numbers.", "لمعرفة أين يتعطل القمع. يقرأ الأرقام فقط."), {
    flow: [
      S("start", "You ask why sales is slow", "تسأل لماذا تتباطأ المبيعات"),
      S("step", "It reads the latest funnel numbers", "يقرأ أحدث أرقام القمع"),
      S("step", "It names the biggest bottleneck, with its counts and margin", "يسمّي أكبر عنق زجاجة، بأعداده وهامشه"),
      S("step", "It names the lever for it and one action for this week", "يسمّي رافعته وخطوة واحدة لهذا الأسبوع"),
      S("end", "You get it in a few lines, plus a close second if there is one", "تصلك في أسطر قليلة، مع ثانٍ قريب إن وُجد"),
    ],
    say: [T("“Why is it slow?”", "«لماذا التباطؤ؟»"), T("“Funnel numbers”", "«أرقام القمع»")],
    needs: [T("Nothing. It reads the numbers.", "لا شيء. يقرأ الأرقام.")],
    rules: [
      T("Every rate comes with its count and its margin.", "كل نسبة تأتي مع عددها وهامشها."),
      T("With too few sends in a test group it gives counts only and names no winner.", "إن قلّت الرسائل في مجموعة التجربة أعطى الأعداد فقط ولم يسمّ فائزاً."),
      T("It sends, schedules and edits nothing.", "لا يرسل ولا يجدول ولا يعدّل شيئاً."),
    ],
  }),
  ready(ID + "-leads", "wave", T("Approve the wave", "اعتمد الموجة"), T("For the next outreach wave. Nothing is approved without your yes.", "للموجة القادمة من الرسائل. لا يُعتمد شيء دون موافقتك."), {
    flow: [
      S("start", "You ask for the pending wave", "تطلب الموجة المنتظرة"),
      S("step", "It shows the schools by record number, with the send limits", "يعرض المدارس برقم السجل، مع حدود الإرسال"),
      S("step", "It shows every message exactly as it will go out", "يعرض كل رسالة كما ستخرج تماماً"),
      S("ask", "Do you say yes, here in this conversation?", "هل تقول نعم، هنا في هذه المحادثة؟", undefined, undefined, [
        B("no", "لا", [S("end", "Nothing is approved. The wave stays on hold.", "لا يُعتمد شيء. تبقى الموجة معلّقة.")]),
        B("yes", "نعم", [S("step", "It records your yes for that wave", "يسجّل موافقتك على تلك الموجة")]),
      ]),
      S("end", "It replies on the proposal with the result", "يرد على المقترح بالنتيجة"),
    ],
    say: [T("“Approve the wave”", "«اعتمد الموجة»"), T("“The next wave”", "«الموجة القادمة»")],
    needs: [T("Your own yes. Nobody can give it for you.", "موافقتك أنت. لا أحد يعطيها نيابة عنك.")],
    rules: [
      T("Schools show as record numbers only: no names, numbers or addresses.", "تظهر المدارس بأرقام السجلات فقط: لا أسماء ولا أرقام ولا عناوين."),
      T("One yes covers the schools and the exact messages. If a message changes afterwards, it is refused.", "موافقة واحدة تشمل المدارس والرسائل كما هي. وإن تغيّرت رسالة بعدها رُفض إرسالها."),
      T("After the yes, the first two touches go out on their own.", "بعد الموافقة تخرج أول محاولتين من تلقاء نفسهما."),
      T("A school that is warm is never in a wave. People work it.", "المدرسة الدافئة لا تدخل موجة. يتولاها الناس."),
    ],
  }),

  // Deals
  {
    id: `${ID}-deals`,
    parent: ID,
    title: T("Deals", "الصفقات"),
    lead: T("Deals turns a warm school into a signed one: quotes, proposals and the close. Sales opens on this part.", "الصفقات تحوّل مدرسة مهتمة إلى مدرسة موقِّعة: عروض الأسعار والعروض والإغلاق. وتفتح المبيعات على هذا الجزء."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-deals-quote`, "Receipt", "Price one school from the approved pricing.", "سعّر مدرسة من التسعير المعتمد."),
          C(`${ID}-deals-request`, "FileSignature", "Scope and quote a request from the website.", "حدّد نطاق طلب من الموقع وسعّره."),
          C(`${ID}-deals-proposal`, "FileText", "Write a full proposal for a school.", "اكتب عرضاً كاملاً لمدرسة."),
          C(`${ID}-deals-sprint`, "Handshake", "Move a sprint deal to its close.", "قرّب صفقة الدورة من إغلاقها."),
          C(`${ID}-deals-call`, "Phone", "Hand a call or a visit to one person.", "أسند اتصالاً أو زيارة إلى شخص."),
        ],
      },
      { head: T("Where it works", "أين يعمل"), items: [T("Repo: hogwarts.", "المستودع: hogwarts.")] },
    ],
  },
  ready(ID + "-deals", "quote", T("Quote a school", "عرض سعر لمدرسة"), T("For pricing one school. It drafts the quote and sends nothing.", "لتسعير مدرسة واحدة. يصيغ العرض ولا يرسل شيئاً."), {
    flow: [
      S("start", "You give the school's record, its students and its market", "تعطي سجل المدرسة وعدد طلابها وسوقها"),
      S("step", "It takes the price and terms from the approved pricing only", "يأخذ السعر والشروط من التسعير المعتمد فقط"),
      S("step", "It writes the quote, Arabic first, English mirrored", "يكتب العرض، بالعربية أولاً ومرآته بالإنجليزية"),
      S("step", "It also writes a two-line message, marked not sent", "يكتب أيضاً رسالة من سطرين، معلَّمة بأنها لم تُرسل"),
      S("step", "It notes on the record that a quote was drafted, not sent", "يدوّن في السجل أن عرضاً صِيغ ولم يُرسل"),
      S("end", "You get the quote, and it goes only after your yes", "يصلك العرض، ولا يخرج إلا بعد موافقتك"),
    ],
    say: [T("“Quote a school”", "«عرض سعر لمدرسة»"), T("“How much for a school?”", "«كم السعر لمدرسة؟»")],
    needs: [T("The CRM record of the school.", "سجل المدرسة في الـ CRM."), T("The number of students.", "عدد الطلاب."), T("The market.", "السوق.")],
    rules: [
      T("Nothing is rounded, discounted or added. A different ask becomes a question for you.", "لا تقريب ولا خصم ولا بند إضافي. وأي طلب مختلف يصبح سؤالاً لك."),
      T("The quote opens with one real result the school gets in its first month, then the price.", "يبدأ العرض بنتيجة حقيقية تناله المدرسة في شهرها الأول، ثم السعر."),
      T("It is never logged as sent.", "لا يُسجَّل أبداً أنه أُرسل."),
    ],
  }),
  ready(ID + "-deals", "request", T("Quote a request", "عرض سعر لطلب"), T("For a request that arrived through the website. It drafts a proposal and sends nothing.", "لطلب وصل عبر الموقع. يصيغ عرضاً ولا يرسل شيئاً."), {
    flow: [
      S("start", "You give the CRM record of the request", "تعطي سجل الطلب في الـ CRM"),
      S("step", "It reads what the client asked for", "يقرأ ما طلبه العميل"),
      S("step", "It writes the scope: what is in, what is out, the effort", "يكتب النطاق: ما يدخل وما يخرج والجهد"),
      S("ask", "Is there an approved rate for this kind of work?", "هل يوجد سعر معتمد لهذا النوع من العمل؟", undefined, undefined, [
        B("no", "لا", [S("step", "It leaves the price as a question for you", "يترك السعر سؤالاً لك")]),
        B("yes", "نعم", [S("step", "It prices the work from that rate", "يسعّر العمل من ذلك السعر")]),
      ]),
      S("step", "It drafts the proposal, Arabic first, marked not sent", "يصيغ العرض، بالعربية أولاً، ومعلَّماً بأنه لم يُرسل"),
      S("end", "It notes it on the record and asks whether to send", "يدوّن ذلك في السجل ويسأل هل يرسل"),
    ],
    say: [T("“Quote a client request”", "«عرض سعر لطلب عميل»"), T("“Quote a mobile app”", "«عرض سعر تطبيق»")],
    needs: [T("The CRM record of the request.", "سجل الطلب في الـ CRM.")],
    rules: [
      T("A price comes only from an approved rate. Without one, it gives scope and effort and asks you.", "السعر يأتي من سعر معتمد فقط. وبدونه يعطي النطاق والجهد ويسألك."),
      T("Every assumption is marked as an assumption.", "كل افتراض يُعلَّم أنه افتراض."),
      T("Nothing is sent until you say yes.", "لا يُرسل شيء حتى تقول نعم."),
    ],
  }),
  ready(ID + "-deals", "proposal", T("Write a proposal", "اكتب عرضاً"), T("For a full proposal to one school. It is a draft for your review.", "لعرض كامل لمدرسة واحدة. وهو مسودة لمراجعتك."), {
    flow: [
      S("start", "You give the school's record and its number of students", "تعطي سجل المدرسة وعدد طلابها"),
      S("step", "It reads what the school has said about its challenge", "يقرأ ما قالته المدرسة عن تحدّيها"),
      S("step", "It uses the approved price and terms, nothing else", "يستخدم السعر والشروط المعتمدة، ولا شيء غيرها"),
      S("step", "It writes the challenge, the solution, the timeline and why databayt", "يكتب التحدي والحل والجدول الزمني ولماذا databayt"),
      S("step", "It adds a two-line message, marked not sent", "يضيف رسالة من سطرين، معلَّمة بأنها لم تُرسل"),
      S("end", "It logs the draft on the record and asks whether to send", "يسجّل المسودة في السجل ويسأل هل يرسل"),
    ],
    say: [T("“Write a proposal”", "«اكتب عرضاً»"), T("“Proposal for a school”", "«عرض لمدرسة»")],
    needs: [T("The CRM record of the school.", "سجل المدرسة في الـ CRM."), T("The number of students and the market.", "عدد الطلاب والسوق.")],
    rules: [
      T("The approved price and terms are the only commercial content. No invented discount, clause or feature.", "السعر والشروط المعتمدة هي المحتوى التجاري الوحيد. لا خصم ولا بند ولا ميزة مخترعة."),
      T("What is only inferred about the school is marked as inferred.", "ما استُنتج عن المدرسة فقط يُعلَّم أنه استنتاج."),
      T("The solution shows one small real result before the price.", "يعرض الحل نتيجة صغيرة حقيقية قبل السعر."),
      T("It goes only after your explicit yes.", "لا يخرج إلا بعد موافقتك الصريحة."),
    ],
  }),
  ready(ID + "-deals", "sprint", T("Close a sprint deal", "أغلق صفقة الدورة"), T("For a sprint task on a deal. It reads and proposes, and changes nothing.", "لمهمة دورة على صفقة. يقرأ ويقترح ولا يغيّر شيئاً."), {
    flow: [
      S("start", "You give the record the sprint task carries", "تعطي السجل الذي تحمله مهمة الدورة"),
      S("step", "It reads where the deal stands and the stall clock", "يقرأ أين وصلت الصفقة ومدة توقفها"),
      S("step", "It sets the next touch and its date", "يحدد المحاولة التالية وتاريخها"),
      S("ask", "Is a quote due?", "هل حان وقت عرض السعر؟", undefined, undefined, [
        B("no", "لا", [S("step", "It drafts the next touch, marked not sent", "يصيغ المحاولة التالية، معلَّمة بأنها لم تُرسل")]),
        B("yes", "نعم", [S("step", "It drafts the touch and the quote from the approved pricing", "يصيغ المحاولة والعرض من التسعير المعتمد")]),
      ]),
      S("end", "It asks what to log and what to send", "يسأل ماذا يسجّل وماذا يرسل"),
    ],
    say: [T("“Close the deal”", "«أغلق الصفقة»"), T("“Move the deal forward”", "«حرّك الصفقة»")],
    needs: [T("The CRM record that the sprint task carries.", "سجل الـ CRM الذي تحمله مهمة الدورة.")],
    rules: [
      T("It changes nothing in the CRM and sends nothing.", "لا يغيّر شيئاً في الـ CRM ولا يرسل شيئاً."),
      T("A quote comes only from the approved pricing. Anything else is a question for you.", "العرض يأتي من التسعير المعتمد فقط. وأي شيء آخر سؤال لك."),
      T("No contact details outside the CRM.", "لا بيانات اتصال خارج الـ CRM."),
    ],
  }),
  ready(ID + "-deals", "call", T("Call or visit order", "طلب اتصال أو زيارة"), T("For handing a call or a visit to one school over to one person.", "لإسناد اتصال أو زيارة لمدرسة واحدة إلى شخص."), {
    flow: [
      S("start", "You order a call or a visit to one school, for one person", "تطلب اتصالاً أو زيارة لمدرسة، لشخص محدد"),
      S("step", "The order names the record, the purpose and the deadline", "يحمل الأمر السجل والغرض والموعد النهائي"),
      S("step", "The call or visit is made, opening with value, not a price", "يتم الاتصال أو الزيارة، بالبدء بقيمة لا بسعر"),
      S("step", "The result goes on the CRM record: date, channel, next step", "تُسجَّل النتيجة في السجل: التاريخ والقناة والخطوة التالية"),
      S("end", "A line on the issue: what was done, the stage, what is left", "سطر على القضية: ما تم والمرحلة وما بقي"),
    ],
    say: [T("“Call order”", "«اطلب اتصال»"), T("“Send someone to visit”", "«زيارة مدرسة»")],
    needs: [T("The CRM record of the school.", "سجل المدرسة في الـ CRM."), T("The purpose, who does it, and by when.", "الغرض ومن ينفّذه ومتى.")],
    rules: [
      T("The caller asks: who decides and when, how many students, what they use today, what would make them start, what stops them.", "يسأل المتصل: من يقرر ومتى، وكم طالباً، وماذا يستخدمون اليوم، وما الذي يجعلهم يبدؤون، وما الذي يوقفهم."),
      T("No discount, extra month or new feature is offered. The answer is: I will check and come back.", "لا يُعرض خصم ولا شهر إضافي ولا ميزة جديدة. والجواب: سأتحقق وأعود إليكم."),
      T("No phone number, name or agreed figure goes on the issue. Only the CRM holds them.", "لا رقم هاتف ولا اسم ولا رقم متفق عليه على القضية. الـ CRM وحده يحملها."),
      T("Nothing is sent in the company's name without your approval.", "لا يُرسل شيء باسم الشركة دون موافقتك."),
    ],
  }),

  // Payments
  {
    id: `${ID}-payments`,
    parent: ID,
    title: T("Payments", "التحصيل"),
    lead: T("Payments keeps track of what schools owe and drafts the reminders.", "التحصيل يتابع ما على المدارس من دفعات ويصيغ التذكيرات."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [C(`${ID}-payments-collect`, "Banknote", "Instalments that are late or due soon.", "الدفعات المتأخرة أو القريبة الاستحقاق.")],
      },
      { head: T("Where it works", "أين يعمل"), items: [T("Repo: hogwarts.", "المستودع: hogwarts.")] },
    ],
  },
  ready(ID + "-payments", "collect", T("Collect a payment", "تحصيل دفعة"), T("For seeing which instalments are late or due soon. It only reads and drafts.", "لمعرفة أي دفعات متأخرة أو قريبة الاستحقاق. يقرأ ويصيغ فقط."), {
    flow: [
      S("start", "You ask who owes us", "تسأل من عليه دفعة"),
      S("step", "It reads each deal's contract and the payments logged", "يقرأ عقد كل صفقة والدفعات المسجّلة"),
      S("step", "It lists every instalment that is late or due soon", "يسرد كل دفعة متأخرة أو قريبة الاستحقاق"),
      S("step", "It drafts one short reminder for each, Arabic first", "يصيغ تذكيراً قصيراً لكل واحدة، بالعربية أولاً"),
      S("end", "You get the table, and two questions: what was paid, shall I send", "يصلك الجدول وسؤالان: ما الذي دُفع، وهل أرسل"),
    ],
    say: [T("“Collect a payment”", "«تحصيل دفعة»"), T("“Who owes us?”", "«من عليه دفعة؟»")],
    needs: [T("Nothing. It reads the CRM.", "لا شيء. يقرأ الـ CRM."), T("How far ahead to look, if you want a window.", "إلى أي مدى يتطلع، إن أردت نافذة زمنية.")],
    rules: [
      T("Amounts come only from the contract on the deal. If there is none, it says unknown and asks you.", "المبالغ من عقد الصفقة فقط. وإن لم يوجد قال غير معروف وسألك."),
      T("A payment counts as collected only when you confirm the money arrived. A promise or a screenshot is logged as a promise.", "لا تُحسب الدفعة محصّلة إلا حين تؤكد وصول المال. والوعد أو لقطة الشاشة يُسجَّل وعداً."),
      T("Reminders are polite and short, on the school's own channel. None before the due date unless the school asked.", "التذكيرات مهذبة وقصيرة، على قناة المدرسة نفسها. ولا شيء قبل الاستحقاق إلا إذا طلبت المدرسة."),
      T("It changes nothing in the CRM and sends nothing.", "لا يغيّر شيئاً في الـ CRM ولا يرسل شيئاً."),
    ],
  }),

  // Loose requests
  ready(ID, "pitch", T("Pitch a block", "اعرض بلوكاً"), T("For showing one product block to a lead. It drafts the pitch and sends nothing.", "لعرض بلوك من المنتج على عميل محتمل. يصيغ العرض ولا يرسل شيئاً."), {
    flow: [
      S("start", "You name the block, and the lead's record if you have one", "تسمّي البلوك، وسجل العميل إن وُجد"),
      S("step", "It reads the block's own code and docs first", "يقرأ شيفرة البلوك ووثائقه أولاً"),
      S("ask", "Could it read them?", "هل استطاع قراءتها؟", undefined, undefined, [
        B("no", "لا", [S("fail", "It says so and stops. No pitch from memory.", "يقول ذلك ويتوقف. لا عرض من الذاكرة.")]),
        B("yes", "نعم", [S("step", "It picks one small real result the lead can picture", "يختار نتيجة صغيرة حقيقية يتخيلها العميل")]),
      ]),
      S("step", "It writes a short message, or the points for a live demo", "يكتب رسالة قصيرة، أو نقاط لعرض حي"),
      S("end", "You get the draft and the list of what it read", "يصلك المسودة وقائمة ما قرأه"),
    ],
    say: [T("“Pitch this block”", "«قدّم البلوك»"), T("“Block pitch”", "«عرض البلوك»")],
    needs: [T("The block.", "البلوك."), T("The CRM record of the lead, if the pitch is for one lead.", "سجل العميل، إن كان العرض لعميل بعينه.")],
    rules: [
      T("It names only what it saw the block do. No invented feature.", "يذكر ما رآه البلوك يفعله فقط. لا ميزة مخترعة."),
      T("No price, discount or term. A price is the approved price, not this pitch.", "لا سعر ولا خصم ولا شرط. السعر هو السعر المعتمد، لا هذا العرض."),
      T("Nothing is sent or logged until you say yes.", "لا يُرسل شيء ولا يُسجَّل حتى تقول نعم."),
    ],
  }),
  ready(ID, "pickup", T("My work order", "أمر عملي"), T("For a sales work order on GitHub that is assigned to you.", "لأمر عمل في المبيعات على GitHub أُسند إليك."), {
    flow: [
      S("start", "You give the link of the order", "تعطي رابط الأمر"),
      S("step", "It reads the order and claims it", "يقرأ الأمر ويستلمه"),
      S("step", "The call or visit is made", "يتم الاتصال أو الزيارة"),
      S("step", "The result is logged on the CRM record the order names", "تُسجَّل النتيجة في سجل الـ CRM الذي يذكره الأمر"),
      S("end", "It replies on the issue: what is done, the stage, what is left", "يرد على القضية: ما تم والمرحلة وما بقي"),
    ],
    say: [T("“My sales order”", "«طلب المبيعات»"), T("“My task”", "«مهمتي»")],
    needs: [T("The link of the issue.", "رابط القضية.")],
    rules: [
      T("It does only what the order says. If it is blocked, it says so on the issue.", "ينفّذ ما يقوله الأمر فقط. وإن تعذّر العمل قال ذلك على القضية."),
      T("No contact details or agreed figures on the issue. They live in the CRM record.", "لا بيانات اتصال ولا أرقام متفق عليها على القضية. تبقى في سجل الـ CRM."),
    ],
  }),
]
