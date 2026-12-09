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
]
