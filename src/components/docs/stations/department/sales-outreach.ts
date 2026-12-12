// docs/stations/department/sales-outreach: the Sales folder's Outreach part with its ready requests.
import type { Page } from "../../config.ts"
import { B, C, part, ready, S, T } from "../helpers.ts"
import { OUTREACH_LINE_ID } from "../outreach-line.ts"
import { sprintRunId, sprintRunPage } from "../sprint-run.ts"
import { ID } from "./sales-id.ts"

export const SALES_OUTREACH: Page[] = [
  {
    id: `${ID}-outreach`,
    parent: ID,
    title: T("Outreach", "التواصل"),
    lead: T("Outreach runs the loop: one queue per brand, each send replaced by a new school, and every 10 sends a pause, a digest and the next funnel version. It follows up and holds the controls of the line: pause, resume, set the daily cap.", "هذا الجزء يدير الحلقة: طابور لكل علامة، وكل إرسال تحل محله مدرسة جديدة، وكل 10 رسائل توقف وملخص ونسخة قمع تالية. ويتابع ويملك أزرار الخط: إيقاف واستئناف وتحديد السقف اليومي."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-outreach-followup`, "PhoneCall", "Who to follow up today.", "من نتابع اليوم."),
          C(`${ID}-outreach-why`, "Gauge", "Why the funnel is slow.", "لماذا يتباطأ القمع."),
          C(`${ID}-outreach-propose`, "Send", "Draw the next wave for your yes.", "اسحب الموجة القادمة لموافقتك."),
          C(`${ID}-outreach-wave`, "CheckCheck", "Review and approve the next wave.", "راجع الموجة القادمة واعتمدها."),
          C(`${ID}-outreach-report`, "ChartColumn", "What the last wave did.", "ماذا فعلت الموجة الأخيرة."),
          C(`${ID}-outreach-line`, "SlidersHorizontal", "Pause or resume the line, stop a wave, set the cap.", "أوقف الخط أو استأنفه، أوقف موجة، حدّد السقف."),
          C(sprintRunId(`${ID}-outreach`), "Workflow", "The sprint, its standard issues and prompts, the issue door, and the first run.", "السبرنت وقضاياه وأوامره القياسية، وباب القضايا، والتشغيل الأول."),
        ],
      },
      { head: T("How the line works", "كيف يعمل الخط"), cards: [C(OUTREACH_LINE_ID, "Route", "From an order to a digest, with the live controls of each step.", "من الأمر إلى الملخص، مع التحكم المباشر بكل خطوة.")] },
      ...part({
        owns: [
          T("The wave proposal, its ledger and its one yes.", "مقترح الموجة وسجلّها وموافقتها الواحدة."),
          T("The line's controls: pause, daily cap and quiet hours.", "أزرار الخط: الإيقاف والسقف اليومي وساعات الهدوء."),
          T("The daily follow-up list and the funnel numbers.", "قائمة المتابعة اليومية وأرقام القمع."),
        ],
        not: [
          T("Finding, scoring and ranking the shortlist: Leads.", "إيجاد القائمة المختصرة وتقييمها وترتيبها: العملاء المحتملون."),
          T("A reply once it has arrived: Chat.", "الرد بعد وصوله: المحادثات."),
          T("Brand posts and campaigns that bring schools in: Marketing.", "منشورات العلامة والحملات التي تجلب المدارس: التسويق."),
        ],
        numbers: [
          T("The result: the reply rate per wave.", "النتيجة: نسبة الرد لكل موجة."),
          T("The lead: waves sent.", "المؤشر السابق: الموجات المرسلة."),
        ],
        runs: [
          T("Daily: the follow-up list, who needs a person today.", "يومياً: قائمة المتابعة، من يحتاج شخصاً اليوم."),
          T("Thursday: the next wave is proposed for your yes. It asks first, because it files a public issue.", "الخميس: تُقترح الموجة القادمة لموافقتك. ويسأل أولاً لأنه يفتح قضية عامة."),
        ],
        menu: [T("Hogwarts: Queue (it opens here), Funnel, Follow up and Line. Mkan: Funnel and Viewings.", "هوغورتس: الطابور (تفتح عليه)، والقمع، والمتابعة، والخط. مكان: القمع والمعاينات.")],
      }),
      {
        head: T("The funnel", "القمع"),
        items: [
          T("Hogwarts funnel v1: eight stages from the opener to payment, each with a goal, an owner and an exit signal.", "قمع هوغورتس v1: ثماني مراحل من الافتتاحية إلى الدفع، لكلٍّ هدف ومسؤول وإشارة خروج."),
          T("Its messages are written in Arabic and English, at the approved price.", "رسائله مكتوبة بالعربية والإنجليزية، بالسعر المعتمد."),
        ],
      },
      { head: T("Where it works", "أين يعمل"), items: [T("Repos: hogwarts and mkan.", "المستودعات: hogwarts وmkan.")] },
    ],
  },
  ready(ID + "-outreach", "followup", T("Who to follow up", "من أتابع اليوم؟"), T("For deciding who to follow up today. It reads and ranks, and sends nothing.", "لتقرر من تتابع اليوم. يقرأ ويرتّب ولا يرسل شيئاً."), {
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
  ready(ID + "-outreach", "why", T("Why is it slow?", "لماذا التباطؤ؟"), T("For finding where the funnel is stuck. It only reads the numbers.", "لمعرفة أين يتعطل القمع. يقرأ الأرقام فقط."), {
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
  ready(ID + "-outreach", "propose", T("Propose the next wave", "اقترح الموجة التالية"), T("For drawing a wave out of turn, or drawing the weekly one again. It draws and stops.", "لسحب موجة خارج موعدها، أو إعادة سحب موجة الأسبوع. يسحب ويتوقف."), {
    flow: [
      S("start", "You ask for the next wave, from the top, the bottom or a spread", "تطلب الموجة القادمة، من الأعلى أو الأسفل أو عيّنة موزّعة"),
      S("step", "The planner prints the wave: recipients, segments, variants and caps", "يطبع المخطِّط الموجة: المستلمين والشرائح والنسخ والسقوف"),
      S("ask", "Write the proposal?", "هل نكتب المقترح؟", undefined, undefined, [
        B("no", "لا", [S("end", "Nothing is written.", "لا يُكتب شيء.")]),
        B("yes", "نعم", [S("step", "It writes the proposal, still not approved", "يكتب المقترح، غير معتمد بعد")]),
      ]),
      S("end", "The proposal waits for its own yes in Approve the wave", "ينتظر المقترح موافقته في اعتمد الموجة"),
    ],
    say: [T("“Propose the next wave”", "«اقترح الموجة التالية»"), T("“Draw up the next wave”", "«جهّز اقتراح موجة جديدة»")],
    needs: [T("The draw order, if not from the top.", "ترتيب السحب، إن لم يكن من الأعلى.")],
    rules: [
      T("The wave grows 10, 20, 30 only after the last one delivered to at least 80% of the schools it reached.", "تكبر الموجة 10 ثم 20 ثم 30 فقط بعد أن تُسلَّم سابقتها إلى 80% على الأقل ممن وصلتهم."),
      T("A warm school is never in a wave. People work it.", "المدرسة الدافئة لا تدخل موجة. يتولاها الناس."),
      T("Recipients show as record numbers and messages by their hash: the proposal is public.", "يظهر المستلمون بأرقام السجلات والرسائل ببصمتها: المقترح علني."),
    ],
  }),
  ready(ID + "-outreach", "wave", T("Approve the wave", "اعتمد الموجة"), T("For the next outreach wave. Nothing is approved without your yes.", "للموجة القادمة من الرسائل. لا يُعتمد شيء دون موافقتك."), {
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
  ready(ID + "-outreach", "report", T("What the wave did", "ماذا فعلت الموجة"), T("For reading a wave back, so the next one is drawn from evidence. It only reads.", "لقراءة نتيجة موجة، كي تُسحب التالية من دليل. يقرأ فقط."), {
    flow: [
      S("start", "You name the wave", "تسمّي الموجة"),
      S("step", "It reads the wave's ledger: sent, delivered, replied", "يقرأ سجل الموجة: أُرسل، سُلّم، ردّ"),
      S("step", "It gives each rate with its count and interval", "يعطي كل نسبة مع عددها ومجالها"),
      S("step", "It splits the replies by variant and by segment", "يقسم الردود حسب النسخة والشريحة"),
      S("end", "You get the table and the one change for the next wave", "يصلك الجدول والتغيير الواحد للموجة القادمة"),
    ],
    say: [T("“How did the last wave do?”", "«نتيجة الموجة الأخيرة»"), T("“What the wave did”", "«ماذا فعلت الموجة»")],
    needs: [T("The wave, if not the last one.", "الموجة، إن لم تكن الأخيرة.")],
    rules: [
      T("Under 10 sends per arm it gives counts only and names no winner.", "تحت 10 رسائل لكل ذراع يعطي الأعداد فقط ولا يسمّي فائزاً."),
      T("A ledger row is never copied: it holds a contact and a reply.", "لا يُنسخ صف من السجل: فيه جهة اتصال ورد."),
      T("It sends nothing and changes no ledger.", "لا يرسل شيئاً ولا يغيّر أي سجل."),
    ],
  }),
  ready(ID + "-outreach", "line", T("Control the line", "تحكّم بالخط"), T("For pausing the sender, stopping one wave or setting the daily cap.", "لإيقاف المرسِل أو موجة بعينها أو تحديد السقف اليومي."), {
    flow: [
      S("start", "You say what to do: pause, resume, stop a wave, start a wave or set the cap", "تقول ما تريد: إيقاف أو استئناف أو إيقاف موجة أو تشغيلها أو تحديد السقف"),
      S("step", "It shows the line now: paused or running, the cap, the quiet hours, the stopped waves", "يعرض الخط الآن: موقوف أم يعمل، والسقف، وساعات الهدوء، والموجات الموقوفة"),
      S("ask", "Does the change make the line send more?", "هل يجعل التغيير الخط يرسل أكثر؟", undefined, undefined, [
        B("no", "لا", [S("step", "A pause or a stop is applied at once", "الإيقاف يُنفَّذ فوراً")]),
        B("yes", "نعم", [S("step", "It waits for your yes, then applies it", "ينتظر موافقتك ثم ينفّذه")]),
      ]),
      S("end", "You get the line before and after", "يصلك الخط قبل التغيير وبعده"),
    ],
    say: [T("“Pause the line”", "«أوقف الخط»"), T("“Stop the wave”", "«أوقف الموجة»")],
    needs: [T("The action, and the wave or the cap if it needs one.", "الإجراء، والموجة أو السقف إن احتاجهما.")],
    rules: [
      T("Pausing and stopping only make the line quieter. Starting, resuming and raising the cap need your yes.", "الإيقاف يجعل الخط أهدأ فقط. أما التشغيل والاستئناف ورفع السقف فتحتاج موافقتك."),
      T("The cap never goes past what the approved wave allows.", "السقف لا يتجاوز ما تسمح به الموجة المعتمدة."),
      T("The line's secret never appears in a chat, an issue or a note.", "سرّ الخط لا يظهر في محادثة ولا قضية ولا ملاحظة."),
    ],
  }),
  sprintRunPage(`${ID}-outreach`, T("outreach", "التواصل"), {
    issue: "kun#378",
    happened: [
      T("12-12, 15:22. The sprint job picked kun#378 (P0): write funnel v1 for hogwarts, opener to payments, in Arabic and English.", "12-12، 15:22. اختارت مهمة السبرنت kun#378 (P0): كتابة القمع v1 لهوغورتس، من الافتتاحية إلى الدفع، بالعربية والإنجليزية."),
      T("The prompt compiler wrote its five-part prompt on the issue; the issue door saw the engine's fingerprint and ran it with no yes.", "كتب مُعدّ الأوامر أمره ذا الأجزاء الخمسة على القضية، ورأى باب القضايا بصمة المحرك فشغّلها دون موافقة."),
      T("A headless Sonnet run took 28 turns, about ten minutes, and wrote departments/sales/funnel/hogwarts/v1.json with five tests.", "أخذ تشغيل Sonnet بلا واجهة 28 دورة، نحو عشر دقائق، وكتب departments/sales/funnel/hogwarts/v1.json مع خمسة اختبارات."),
      T("Eight stages, each with a goal, Arabic and English templates, an owner and an exit signal, priced from the 11-29 decision.", "ثماني مراحل لكل منها هدف وقوالب عربية وإنجليزية ومسؤول وإشارة خروج، بسعر قرار 11-29."),
      T("One test elsewhere on main was red, so the run committed nothing and reported on the issue. That is the rule working.", "كان اختبار آخر على main أحمر، فلم يودع التشغيل شيئاً وكتب تقريره على القضية. هكذا تعمل القاعدة."),
      T("The red test was fixed, all 1017 passed, and the funnel landed on main (8be7f33).", "أُصلح الاختبار الأحمر، ونجحت الـ 1017 كلها، ودخل القمع إلى main (8be7f33)."),
    ],
    taught: [
      T("The run listed Fable beside Sonnet: the advisor setting was leaking into headless runs. Every headless run now pins the advisor to Sonnet.", "أظهر التشغيل Fable بجانب Sonnet: إعداد المستشار كان يتسرب إلى التشغيل بلا واجهة. والآن يُثبَّت المستشار على Sonnet في كل تشغيل بلا واجهة."),
      T("The door marks a task for review even when the run committed nothing. Fixing that is next.", "الباب يضع المهمة للمراجعة حتى لو لم يودع التشغيل شيئاً. وإصلاح ذلك هو التالي."),
      T("Before the loop sends from it, a person reads: the UAE and USD minimums (worked out as price × 250), the follow-up days, and the new wording for touches 3–4 and objections.", "قبل أن ترسل الحلقة منه يقرأ شخص: الحد الأدنى للإمارات والدولار (محسوباً كالسعر × 250)، وأيام المتابعة، والصياغة الجديدة للمحاولتين 3 و4 والاعتراضات."),
    ],
  }),
]
