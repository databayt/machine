// docs/stations/department/sales-outreach: the Sales folder's Outreach part with its ready requests.
import type { Page } from "../../config.ts"
import { B, C, ready, S, T } from "../helpers.ts"
import { OUTREACH_LINE_ID } from "../outreach-line.ts"
import { ID } from "./sales-id.ts"

export const SALES_OUTREACH: Page[] = [
  {
    id: `${ID}-outreach`,
    parent: ID,
    title: T("Outreach", "التواصل"),
    lead: T("Outreach sends the waves, follows up, and holds the controls of the line: pause, stop a wave, set the daily cap.", "هذا الجزء يرسل الموجات ويتابع ويملك أزرار الخط: إيقاف، وإيقاف موجة، وتحديد السقف اليومي."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-outreach-followup`, "PhoneCall", "Who to follow up today.", "من نتابع اليوم."),
          C(`${ID}-outreach-why`, "Gauge", "Why the funnel is slow.", "لماذا يتباطأ القمع."),
          C(`${ID}-outreach-wave`, "CheckCheck", "Review and approve the next wave.", "راجع الموجة القادمة واعتمدها."),
          C(`${ID}-outreach-line`, "SlidersHorizontal", "Pause or resume the line, stop a wave, set the cap.", "أوقف الخط أو استأنفه، أوقف موجة، حدّد السقف."),
        ],
      },
      { head: T("How the line works", "كيف يعمل الخط"), cards: [C(OUTREACH_LINE_ID, "Route", "From an order to a digest, with the live controls of each step.", "من الأمر إلى الملخص، مع التحكم المباشر بكل خطوة.")] },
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
]
