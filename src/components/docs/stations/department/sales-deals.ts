// docs/stations/department/sales-deals: the Sales folder's Deals and Payments parts with their ready requests.
import type { Page } from "../../config.ts"
import { B, C, ready, S, T } from "../helpers.ts"
import { ID } from "./sales-id.ts"

export const SALES_DEALS: Page[] = [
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
]
