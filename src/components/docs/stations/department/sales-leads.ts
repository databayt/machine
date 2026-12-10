// docs/stations/department/sales-leads: the Sales folder's Leads part with its ready requests.
import type { Page } from "../../config.ts"
import { B, C, ready, S, T } from "../helpers.ts"
import { ID } from "./sales-id.ts"

export const SALES_LEADS: Page[] = [
  // Leads
  {
    id: `${ID}-leads`,
    parent: ID,
    title: T("Leads", "العملاء المحتملون"),
    lead: T("Leads finds schools worth contacting, describes them and picks who goes next.", "هذا الجزء يجد المدارس الجديرة بالتواصل، ويصفها، ويختار من يأتي بعد ذلك."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-leads-find`, "Search", "New schools worth contacting this week.", "مدارس جديدة تستحق التواصل هذا الأسبوع."),
          C(`${ID}-leads-qualify`, "BadgeCheck", "Where a school that replied stands.", "أين وصلت مدرسة ردّت علينا."),
          C(`${ID}-leads-score`, "Gauge", "How ready one lead is to be reached.", "مدى جاهزية عميل للتواصل معه."),
          C(`${ID}-leads-shortlist`, "ListChecks", "Draw the shortlist for the next wave.", "اسحب القائمة المختصرة للموجة القادمة."),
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
]
