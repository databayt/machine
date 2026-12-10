// docs/stations/department/support: the Support folder: its four parts, their ready requests, and the page of the Support line that tells each in full.
// Written from kun/departments/support/pack.json and its formulas.
import type { Page } from "../../config.ts"
import { B, C, ready, S, T } from "../helpers.ts"

const ID = "order-department-support"

export const SUPPORT: Page[] = [
  {
    id: ID,
    parent: "order-department",
    title: T("Support", "الدعم"),
    lead: T(
      "Support answers schools, finds why things break and keeps the products and domains healthy. It has four parts. Nothing reaches a person without the owner's explicit yes.",
      "الدعم يجيب المدارس، ويعرف لماذا يتعطل الشيء، ويحافظ على سلامة المنتجات والنطاقات. ولا يصل شيء إلى أي شخص دون موافقة المالك الصريحة.",
    ),
    blocks: [
      {
        head: T("Inside Support", "داخل الدعم"),
        cards: [
          C(`${ID}-desk`, "Headset", "School cases, the doors and user reports.", "حالات المدارس والأبواب وبلاغات المستخدمين."),
          C(`${ID}-knowledge`, "BookOpen", "Answers, guides, videos and gaps.", "الإجابات والأدلة والفيديو والفجوات."),
          C(`${ID}-incidents`, "Siren", "Outages, deploys and domains.", "الانقطاعات والنشر والنطاقات."),
          C(`${ID}-success`, "HeartPulse", "Take a school from yes to live.", "خذ مدرسة من الموافقة إلى التشغيل."),
          C(`${ID}-classify`, "Split", "Sort an incoming case: guide or change.", "افرز حالة واردة: دليل أو تعديل."),
          C(`${ID}-pickup`, "Inbox", "Do a work order given to you.", "نفّذ أمر عمل أُسند إليك."),
        ],
      },
      { head: T("How the line works", "كيف يعمل الخط"), cards: [C("support-line", "LifeBuoy", "The eight stations from a door to the ledger, each card with its reason.", "المحطات الثماني من الباب إلى السجل، وكل بطاقة مع سببها.")] },
      {
        head: T("Always true here", "ما يسري هنا دائماً"),
        items: [
          T("The paying customer comes first. A school that is down is P0.", "العميل الذي يدفع أولاً. والمدرسة المتوقفة هي P0."),
          T("A report is never worked until a decision-maker has accepted it.", "لا يُعمل على بلاغ ما لم يقبله صاحب قرار."),
          T(
            "Answers go in the customer's language, calm, with no promise we cannot keep. Nothing reaches a person without the owner's explicit yes.",
            "الأجوبة بلغة العميل، هادئة، دون وعد لا نستطيع الوفاء به. ولا يصل شيء إلى أي شخص دون موافقة المالك الصريحة.",
          ),
          T("No student or parent data outside the ticket. A note or an issue carries the case number only.", "لا بيانات طلاب ولا أولياء أمور خارج التذكرة. والملاحظة أو القضية تحمل رقم الحالة فقط."),
        ],
      },
      {
        head: T("Where it works", "أين يعمل"),
        items: [
          T("Repos: hogwarts, kun and mkan.", "المستودعات: hogwarts وkun وmkan."),
          T("Its data is private: only Claude, with your own sign-in.", "بياناته خاصة: Claude وحده، وبتسجيل دخولك أنت."),
        ],
      },
    ],
  },


  // Desk
  {
    id: `${ID}-desk`,
    parent: ID,
    title: T("Support desk", "مكتب الدعم"),
    lead: T(
      "The desk works one school at a time: it reads the groups and the doors, finds causes, drafts replies, logs each case and takes the user reports. Replies are held until the owner says yes. Support opens on this part.",
      "المكتب يعمل على مدرسة واحدة في كل مرة: يقرأ المجموعات والأبواب، ويجد الأسباب، ويصيغ الردود، ويسجّل كل حالة، ويتولى بلاغات المستخدمين. وتبقى الردود محجوزة حتى يقول المالك نعم. ويفتح الدعم على هذا الجزء.",
    ),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-desk-diagnose`, "Stethoscope", "Find the cause of one case.", "اعرف سبب حالة واحدة."),
          C(`${ID}-desk-reply`, "MessageSquareReply", "Draft replies, held until you say yes.", "صغ الردود، محجوزة حتى تقول نعم."),
          C(`${ID}-desk-ledger`, "ScrollText", "Log what happened on a case.", "سجّل ما جرى في حالة."),
          C(`${ID}-desk-loop`, "RefreshCw", "One full pass for one school.", "دورة كاملة لمدرسة واحدة."),
          C(`${ID}-desk-auto`, "Bot", "Whether a reply may go without a person (off).", "هل يجوز إرسال رد دون شخص (متوقف)."),
          C(`${ID}-desk-read`, "MessagesSquare", "Read a school's groups, list new cases.", "اقرأ مجموعات مدرسة واسرد الحالات الجديدة."),
          C(`${ID}-desk-health`, "Activity", "Which door is live, off or failing.", "أي باب حي أو متوقف أو فاشل."),
          C(`${ID}-desk-decide`, "ListChecks", "The open reports, take or reject.", "البلاغات المفتوحة: اقبل أو ارفض."),
          C(`${ID}-desk-fix`, "Wrench", "Fix the reports you accepted.", "أصلح البلاغات التي قبلتها."),
        ],
      },
      {
        head: T("How it works", "كيف يعمل"),
        cards: [
          C("support-line-send", "Headset", "The send gate: where a person taps Send.", "بوابة الإرسال: حيث يضغط شخص إرسال."),
          C("support-line-doors", "MessagesSquare", "The doors: how a question comes in.", "الأبواب: كيف يدخل السؤال."),
          C("support-line-subs", "Flag", "The parts of Support and their tabs.", "أجزاء الدعم وتبويباتها."),
        ],
      },
      { head: T("Where it works", "أين يعمل"), items: [T("Repos: hogwarts and mkan.", "المستودعات: hogwarts وmkan.")] },
    ],
  },
  ready(ID + "-desk", "diagnose", T("Diagnose a case", "شخّص حالة"), T("For finding why one case happens. It never writes to the live product.", "لمعرفة لماذا تحدث حالة واحدة. لا يكتب أبداً في المنتج الحي."), {
    flow: [
      S("start", "You give the case number", "تعطي رقم الحالة"),
      S("step", "It reads the case from the ledger", "يقرأ الحالة من الدفتر"),
      S("step", "It makes the problem happen again on the demo school first", "يعيد إحداث المشكلة أولاً على المدرسة التجريبية"),
      S("step", "It finds the cause and what fixes it", "يجد السبب وما يصلحه"),
      S("ask", "Does the fix change the live product or the code?", "هل يغيّر الإصلاح المنتج الحي أو الشيفرة؟", undefined, undefined, [
        B("no", "لا", [S("step", "It reports the fix and its risk", "يذكر الإصلاح ومخاطره")]),
        B("yes", "نعم", [S("step", "It turns that into a question for you and changes nothing", "يحوّل ذلك إلى سؤال لك ولا يغيّر شيئاً")]),
      ]),
      S("end", "You get the cause in two lines, what it reproduced, and the fix", "يصلك السبب في سطرين وما أعاد إنتاجه والإصلاح"),
    ],
    say: [T("“Diagnose the case”", "«شخّص الحالة»"), T("“Why can the user not log in?”", "«لماذا لا يستطيع المستخدم الدخول؟»")],
    needs: [T("The school.", "المدرسة."), T("The case number.", "رقم الحالة.")],
    rules: [
      T("The live product is read-only. A read is fine. A write needs you to say apply, and a backup comes first.", "المنتج الحي للقراءة فقط. القراءة جائزة، والكتابة تحتاج أن تقول نفّذ، وتسبقها نسخة احتياطية."),
      T("No deploys or heavy reads during the school day.", "لا نشر ولا قراءات ثقيلة أثناء اليوم الدراسي."),
      T("A PIN that works is never issued again.", "لا يُصدَر من جديد PIN يعمل."),
      T("No names, numbers or PINs in any note. The case number only.", "لا أسماء ولا أرقام ولا PIN في أي ملاحظة. رقم الحالة فقط."),
    ],
  }),
  ready(ID + "-desk", "reply", T("Draft the replies", "صغ الردود"), T("For the cases waiting for an answer. Every reply is held until you say yes to it.", "للحالات التي تنتظر جواباً. كل رد محجوز حتى تقول نعم له."), {
    flow: [
      S("start", "You pick the school", "تختار المدرسة"),
      S("step", "It takes the open cases that wait for an answer", "يأخذ الحالات المفتوحة التي تنتظر جواباً"),
      S("ask", "Does the knowledge base have an answer?", "هل في قاعدة المعرفة جواب؟", undefined, undefined, [
        B("no", "لا", [S("end", "The case is marked as needing a person, and becomes your question", "تُعلَّم الحالة بأنها تحتاج شخصاً، وتصبح سؤالاً لك")]),
        B("yes", "نعم", [S("step", "It drafts a short, calm reply in the person's language", "يصيغ رداً قصيراً وهادئاً بلغة صاحب الحالة")]),
      ]),
      S("step", "Each draft is held at the send gate, marked not sent", "كل مسودة محجوزة عند بوابة الإرسال، ومعلَّمة بأنها لم تُرسل"),
      S("end", "You decide on each reply one by one, and only a yes sends it", "تقرر في كل رد على حدة، ولا يُرسل إلا بنعم"),
    ],
    say: [T("“Draft the replies”", "«صغ الردود»"), T("“Answer the waiting cases”", "«أجب عن الحالات»")],
    needs: [T("The school. One school per run.", "المدرسة. مدرسة واحدة في كل مرة.")],
    rules: [
      T("Nothing is sent until you say yes to that reply, one by one.", "لا يُرسل شيء حتى تقول نعم لذلك الرد، واحداً واحداً."),
      T("A reply goes only to the school's reply group, never to a person in a direct message.", "يذهب الرد إلى مجموعة الردود في المدرسة فقط، ولا يُرسل إلى شخص برسالة خاصة."),
      T("Calm and short, with no promise of a date we do not own.", "هادئ وقصير، دون وعد بموعد لا نملكه."),
      T("No names, numbers, PINs or message text in the repo, an issue or a note.", "لا أسماء ولا أرقام ولا PIN ولا نص رسائل في المستودع أو قضية أو ملاحظة."),
    ],
  }),
  ready(ID + "-desk", "ledger", T("Log the case", "سجّل الحالة"), T("For writing down what happened on a case, so nothing lives only in the chat.", "لتدوين ما جرى في حالة، فلا يبقى شيء في المحادثة وحدها."), {
    flow: [
      S("start", "You name the case and what happened", "تسمّي الحالة وما جرى فيها"),
      S("step", "It writes the stage, the date and the outcome in the ledger", "يكتب المرحلة والتاريخ والنتيجة في الدفتر"),
      S("end", "You get the stage change and what is still open", "يصلك تغيّر المرحلة وما بقي مفتوحاً"),
    ],
    say: [T("“Log the case”", "«سجّل الحالة»"), T("“Close the case”", "«أغلق الحالة»")],
    needs: [T("The school and the case number.", "المدرسة ورقم الحالة."), T("The outcome.", "النتيجة.")],
    rules: [
      T("Only the stage, the date and the outcome go in the ledger.", "المرحلة والتاريخ والنتيجة فقط تدخل الدفتر."),
      T("No names, numbers, PINs or message text.", "لا أسماء ولا أرقام ولا PIN ولا نص رسائل."),
      T("It never marks a reply as sent. A send needs the owner's yes.", "لا يعلّم رداً بأنه أُرسل أبداً. والإرسال يحتاج موافقة المالك."),
    ],
  }),
  ready(ID + "-desk", "loop", T("Run the loop", "شغّل حلقة الدعم"), T("For one full pass over one school. It stops at the send gate.", "لدورة كاملة على مدرسة واحدة. وتتوقف عند بوابة الإرسال."), {
    flow: [
      S("start", "You pick the school", "تختار المدرسة"),
      S("step", "It reads the groups and sorts the cases, a school that is down first", "يقرأ المجموعات ويفرز الحالات، والمدرسة المتوقفة أولاً"),
      S("step", "It diagnoses each case, reading the live product only", "يشخّص كل حالة، ويقرأ المنتج الحي فقط"),
      S("step", "It drafts the replies and logs each case in the ledger", "يصيغ الردود ويسجّل كل حالة في الدفتر"),
      S("step", "Every draft is held at the send gate, marked not sent", "كل مسودة محجوزة عند بوابة الإرسال، ومعلَّمة بأنها لم تُرسل"),
      S("end", "You get the cases table, the held drafts and the first decision", "يصلك جدول الحالات والمسودات المحجوزة وأول قرار"),
    ],
    say: [T("“Run the support loop”", "«شغّل حلقة الدعم»"), T("“One pass of support”", "«دورة دعم»")],
    needs: [T("The school. One school, one pass.", "المدرسة. مدرسة واحدة، ودورة واحدة.")],
    rules: [
      T("Nothing is sent. Drafts wait for the owner's yes.", "لا يُرسل شيء. والمسودات تنتظر موافقة المالك."),
      T("The live product stays read-only. A write or a code change becomes a question for you.", "المنتج الحي للقراءة فقط. وأي كتابة أو تغيير في الشيفرة يصبح سؤالاً لك."),
      T("No names, numbers, PINs or message text anywhere. A case is its case number.", "لا أسماء ولا أرقام ولا PIN ولا نص رسائل في أي مكان. الحالة هي رقمها."),
    ],
  }),
  ready(ID + "-desk", "auto", T("Answer without a person", "أجب دون شخص"), T("For deciding whether one reply may be sent without a person. It sends nothing itself. The switch is off today.", "لتقرير هل يجوز إرسال رد واحد دون شخص. لا يرسل شيئاً بنفسه. والمفتاح متوقف اليوم."), {
    flow: [
      S("start", "You name the case", "تسمّي الحالة"),
      S("step", "It reads the switches: enabled, minimum score, knowledge only, chat and quiet hours", "يقرأ المفاتيح: التفعيل والحد الأدنى للدرجة والمعرفة فقط والمحادثة وساعات الهدوء"),
      S("ask", "Do all six conditions hold?", "هل تتحقق الشروط الستة كلها؟", undefined, undefined, [
        B("no", "لا", [S("end", "The reply is held at the send gate, and it says which condition failed", "يُحجز الرد عند بوابة الإرسال، ويقول أي شرط فشل")]),
        B("yes", "نعم", [S("end", "It writes the ledger line, marked auto, and the send goes through the same path", "يكتب سطر السجل معلَّماً بأنه آلي، ويمر الإرسال من المسار نفسه")]),
      ]),
    ],
    say: [T("“Can this reply go without a person?”", "«هل يجوز إرسال هذا الرد دون شخص؟»")],
    needs: [T("The school and the case number.", "المدرسة ورقم الحالة.")],
    rules: [
      T("It is off until the bench passes and the owner turns it on.", "هو متوقف حتى ينجح المقياس ويشغّله المالك."),
      T("Only a guide case with a live knowledge entry, above the minimum score, outside quiet hours, to the reply group.", "حالة دليل فقط بمدخل معرفة حي، فوق الحد الأدنى للدرجة، خارج ساعات الهدوء، إلى مجموعة الردود."),
      T("The send is the same script as a person's send, logged as auto. Nothing else may send.", "الإرسال هو النص نفسه الذي يرسل به شخص، ويُسجَّل أنه آلي. ولا شيء آخر يرسل."),
    ],
  }),

  ready(ID + "-desk", "read", T("Read the groups", "اقرأ مجموعات المدرسة"), T("For seeing what is new in a school's WhatsApp groups. It reads and sorts, and sends nothing.", "لمعرفة الجديد في مجموعات واتساب لمدرسة. يقرأ ويفرز ولا يرسل شيئاً."), {
    flow: [
      S("start", "You pick the school", "تختار المدرسة"),
      S("step", "It reads the school's groups since the last run", "يقرأ مجموعات المدرسة منذ آخر مرة"),
      S("step", "It sorts the cases by kind and priority, a school that is down first", "يفرز الحالات بالنوع والأولوية، والمدرسة المتوقفة أولاً"),
      S("step", "It checks whether the knowledge base already has an answer", "يتحقق هل في قاعدة المعرفة جواب جاهز"),
      S("end", "You get one numbered table and the decision needed first", "يصلك جدول مرقّم والقرار المطلوب أولاً"),
    ],
    say: [T("“Read the school groups”", "«اقرأ مجموعات المدرسة»"), T("“What is new in the groups?”", "«ما الجديد في المجموعات؟»")],
    needs: [T("The school. One school per run.", "المدرسة. مدرسة واحدة في كل مرة.")],
    rules: [
      T("It reads and sorts only. Nothing is sent, and nothing is written to the live product.", "يقرأ ويفرز فقط. لا يُرسل شيء، ولا يُكتب شيء في المنتج الحي."),
      T("The groups it reads stay read-only. Only the reply group may ever receive a message, and not in this run.", "تبقى المجموعات التي يقرؤها للقراءة فقط. ومجموعة الردود وحدها قد تتلقى رسالة يوماً، وليس في هذه المرة."),
      T("No message text, names, numbers or PINs go into the repo, an issue or a note. A case is its case number.", "لا نص رسائل ولا أسماء ولا أرقام ولا PIN في المستودع أو قضية أو ملاحظة. الحالة هي رقمها."),
    ],
  }),
  ready(ID + "-desk", "health", T("Channel health", "صحة القنوات"), T("For one table of every door of a school and its latest messages. It only reads.", "لجدول واحد لكل أبواب مدرسة وآخر رسائلها. يقرأ فقط."), {
    flow: [
      S("start", "You pick the school", "تختار المدرسة"),
      S("step", "It reads the health of the groups, the chatbot, the report dialog and the help center", "يقرأ صحة المجموعات والمساعد ونافذة البلاغ ومركز المساعدة"),
      S("step", "It marks each door live, off or failing, with the reason when it is not live", "يعلّم كل باب حياً أو متوقفاً أو فاشلاً، مع السبب إن لم يكن حياً"),
      S("end", "You get the table and which door needs a person first", "يصلك الجدول والباب الذي يحتاج شخصاً أولاً"),
    ],
    say: [T("“Channel health”", "«صحة القنوات»"), T("“Which door is down?”", "«أي باب معطل؟»")],
    needs: [T("The school. One school per run.", "المدرسة. مدرسة واحدة في كل مرة.")],
    rules: [
      T("A door that is switched off is off, not failing.", "الباب المعطَّل متوقف لا فاشل."),
      T("It sends nothing and writes nothing to production.", "لا يرسل شيئاً ولا يكتب في الإنتاج."),
      T("No message text, names, numbers or PINs. A case is its case number.", "لا نص رسائل ولا أسماء ولا أرقام ولا PIN. الحالة هي رقمها."),
    ],
  }),

  ready(ID + "-desk", "decide", T("Open reports", "البلاغات المفتوحة"), T("For deciding on the open user reports. It shows them and changes nothing yet.", "للبتّ في بلاغات المستخدمين المفتوحة. يعرضها ولا يغيّر شيئاً بعد."), {
    flow: [
      S("start", "You ask for the open reports", "تطلب البلاغات المفتوحة"),
      S("step", "It lists them from every repo in one numbered table", "يسردها من كل المستودعات في جدول مرقّم"),
      S("step", "It recommends take or reject for each, with the reason", "يوصي لكل بلاغ بقبول أو رفض، مع السبب"),
      S("end", "It asks which to take and which to reject, and waits", "يسأل أيها تقبل وأيها ترفض، وينتظر"),
    ],
    say: [T("“Open reports”", "«البلاغات المفتوحة»"), T("“What did the team report?”", "«ماذا بلّغ الفريق؟»")],
    needs: [T("Nothing. You choose after you see the table.", "لا شيء. تختار بعد أن ترى الجدول.")],
    rules: [
      T("A report is worked only after you accept it.", "لا يُعمل على بلاغ إلا بعد أن تقبله."),
      T("A rejection closes it as not planned, with a one-line reason for the reporter.", "الرفض يغلقه بوصفه غير مخطَّط، مع سبب في سطر للمبلِّغ."),
      T("The order: accepted, verified, team, needs a person, low confidence, old last.", "الترتيب: المقبول ثم الموثَّق ثم الفريق ثم ما يحتاج شخصاً ثم الضعيف، والقديم أخيراً."),
      T("No names or personal data in the table beyond the issue link.", "لا أسماء ولا بيانات شخصية في الجدول سوى رابط القضية."),
    ],
  }),
  ready(ID + "-desk", "fix", T("Fix the accepted reports", "أصلح البلاغات المقبولة"), T("For fixing the reports you accepted, one by one, and saying what is still being fixed.", "لإصلاح البلاغات التي قبلتها، واحداً واحداً، وبيان ما لا يزال قيد الإصلاح."), {
    flow: [
      S("start", "You ask to fix the accepted reports", "تطلب إصلاح البلاغات المقبولة"),
      S("step", "It takes only the reports marked accepted or verified", "يأخذ البلاغات المعلَّمة مقبولة أو موثَّقة فقط"),
      S("step", "It reads, verifies, fixes, builds and pushes each one to main", "يقرأ كل بلاغ ويتحقق ويصلح ويبني ويدفعه إلى main"),
      S("end", "You get a table: the issue, the state and the commit, and what waits for your yes", "يصلك جدول: القضية والحالة والإيداع، وما ينتظر موافقتك"),
    ],
    say: [T("“Fix the accepted reports”", "«أصلح البلاغات المقبولة»")],
    needs: [T("Nothing. The queue is the issues labelled report.", "لا شيء. الطابور هو القضايا الموسومة report.")],
    rules: [
      T("A report no decision-maker accepted is never worked.", "البلاغ الذي لم يقبله صاحب قرار لا يُعمل عليه أبداً."),
      T("Every commit names its issue, on main.", "كل إيداع يسمّي قضيته، على main."),
      T("No names or personal data in a commit, a comment or an issue.", "لا أسماء ولا بيانات شخصية في إيداع أو تعليق أو قضية."),
    ],
  }),

  // Knowledge
  {
    id: `${ID}-knowledge`,
    parent: ID,
    title: T("Knowledge", "المعرفة"),
    lead: T(
      "What the line knows: the answers, the help guides, the videos, and the questions it still cannot answer.",
      "ما يعرفه الخط: الإجابات وأدلة المساعدة والفيديو والأسئلة التي لا يستطيع الإجابة عنها بعد.",
    ),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-knowledge-kb`, "BookOpen", "Save a solved case as an answer.", "احفظ حالة محلولة كجواب."),
          C(`${ID}-knowledge-gap`, "Search", "The questions the knowledge base cannot answer.", "الأسئلة التي لا تجيب عنها قاعدة المعرفة."),
          C(`${ID}-knowledge-video`, "Video", "Which support clip is missing, and a brief for it.", "أي مقطع دعم ناقص، ووصف له."),
        ],
      },
      { head: T("How it works", "كيف يعمل"), cards: [C("support-line-knowledge", "BookOpen", "Knowledge: how a solved case becomes an answer.", "المعرفة: كيف تصير الحالة المحلولة جواباً.")] },
      { head: T("Where it works", "أين يعمل"), items: [T("Repo: hogwarts.", "المستودع: hogwarts.")] },
    ],
  },
  ready(ID + "-knowledge", "kb", T("Record the answer", "سجّل الإجابة"), T("For turning a solved case into a knowledge-base entry, so the next one is answered at once.", "لتحويل حالة محلولة إلى مدخل في قاعدة المعرفة، فيُجاب عن التالية فوراً."), {
    flow: [
      S("start", "You name the solved case", "تسمّي الحالة المحلولة"),
      S("step", "It reads what was solved from the ledger", "يقرأ ما حُلّ من الدفتر"),
      S("step", "It writes the question the way people ask it", "يكتب السؤال كما يسأله الناس"),
      S("step", "It adds the short answer and the steps, with no personal data", "يضيف الجواب القصير والخطوات، دون بيانات شخصية"),
      S("end", "The entry joins the knowledge base, with its case number", "ينضم المدخل إلى قاعدة المعرفة، مع رقم حالته"),
    ],
    say: [T("“Record the answer”", "«سجّل الإجابة»"), T("“Add to the knowledge base”", "«أضف إلى قاعدة المعرفة»")],
    needs: [T("The school.", "المدرسة."), T("The case number.", "رقم الحالة.")],
    rules: [
      T("The knowledge base is public to the repo, so the entry stands alone.", "قاعدة المعرفة علنية داخل المستودع، فيجب أن يكتفي المدخل بنفسه."),
      T("No names, numbers, PINs, school names or message text. It says the user and the school.", "لا أسماء ولا أرقام ولا PIN ولا أسماء مدارس ولا نص رسائل. يقول المستخدم والمدرسة."),
      T("It promises no date or result the product does not give.", "لا يعد بموعد أو نتيجة لا يقدمها المنتج."),
    ],
  }),
  ready(ID + "-knowledge", "gap", T("Knowledge gaps", "فجوات المعرفة"), T("For finding the questions the knowledge base cannot answer yet, ranked by how often they came back. It only reads.", "لإيجاد الأسئلة التي لا تجيب عنها قاعدة المعرفة بعد، مرتبة بعدد عودتها. يقرأ فقط."), {
    flow: [
      S("start", "You pick the school", "تختار المدرسة"),
      S("step", "It lists the cases whose search found no live entry, or only a draft or a stale one", "يسرد الحالات التي لم يجد بحثها مدخلاً حياً، أو وجد مسودة أو قديماً فقط"),
      S("step", "It ranks the gaps by how many cases they came back in", "يرتب الفجوات بعدد الحالات التي عادت فيها"),
      S("end", "You get a numbered table and the first gaps to close", "يصلك جدول مرقّم وأول الفجوات التي تُسدّ"),
    ],
    say: [T("“Knowledge gaps”", "«فجوات المعرفة»"), T("“Which questions have no answer?”", "«أي أسئلة بلا جواب؟»")],
    needs: [T("The school. One school per run.", "المدرسة. مدرسة واحدة في كل مرة.")],
    rules: [
      T("It records no entry itself. Each gap leaves by recording an answer, writing a guide or filming a clip.", "لا يسجّل مدخلاً بنفسه. وكل فجوة تُسدّ بتسجيل جواب أو كتابة دليل أو تصوير مقطع."),
      T("A case is named by its case number only: no names, numbers or message text.", "تُسمّى الحالة برقمها فقط: لا أسماء ولا أرقام ولا نص رسائل."),
    ],
  }),
  ready(ID + "-knowledge", "video", T("Support video gap", "فجوة فيديو الدعم"), T("For finding which support clip is missing or stale, and briefing the most useful one. It records and publishes nothing.", "لإيجاد أي مقطع دعم ناقص أو قديم، ووصف أنفعها. لا يسجّل ولا ينشر شيئاً."), {
    flow: [
      S("start", "You pick the school", "تختار المدرسة"),
      S("step", "It compares the help guides and the gaps with the clips on the CDN", "يقارن أدلة المساعدة والفجوات بالمقاطع على CDN"),
      S("step", "It marks each guide: clip present, missing or stale", "يعلّم كل دليل: المقطع موجود أو ناقص أو قديم"),
      S("end", "You get the table and a brief of six lines for the most useful missing clip", "يصلك الجدول ووصف من ستة أسطر لأنفع مقطع ناقص"),
    ],
    say: [T("“Which support video is missing?”", "«أي فيديو دعم ناقص؟»")],
    needs: [T("The school. One school per run.", "المدرسة. مدرسة واحدة في كل مرة.")],
    rules: [
      T("A brief only. A clip is made through the video department and checked by media-qa.", "وصف فقط. ويُنتَج المقطع عبر قسم الفيديو ويفحصه media-qa."),
      T("No student or parent data in a brief.", "لا بيانات طلاب ولا أولياء أمور في الوصف."),
    ],
  }),

  // Incidents
  {
    id: `${ID}-incidents`,
    parent: ID,
    title: T("Incidents", "الحوادث"),
    lead: T("Incidents handles what breaks in production and keeps deploys and domains healthy.", "الحوادث تعالج ما ينكسر في الإنتاج وتحافظ على سلامة النشر والنطاقات."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-incidents-open`, "Siren", "Production is broken: start a response.", "الإنتاج معطل: ابدأ الاستجابة."),
          C(`${ID}-incidents-sweep`, "Activity", "Deploys, uptime and spend in one table.", "النشر والتوفر والتكلفة في جدول."),
          C(`${ID}-incidents-domain`, "Globe", "Domain expiry, DNS and mail health.", "انتهاء النطاقات وسلامة DNS والبريد."),
        ],
      },
      { head: T("How it works", "كيف يعمل"), cards: [C("support-line-subs", "ListTree", "The parts of Support and their tabs.", "أجزاء الدعم وتبويباتها.")] },
    ],
  },
  ready(ID + "-incidents", "open", T("Open an incident", "افتح حادثة"), T("For when production is broken. A rollback or a change to the live product waits for your yes.", "لحالة تعطل الإنتاج. والتراجع أو أي تغيير في المنتج الحي ينتظر موافقتك."), {
    flow: [
      S("start", "You say what is broken, and in which repo", "تقول ما المعطل، وفي أي مستودع"),
      S("step", "It starts at a severity and confirms it", "يبدأ بدرجة خطورة ويؤكدها"),
      S("step", "It diagnoses with the traces and the logs", "يشخّص بالتتبعات والسجلات"),
      S("ask", "Does the fix need a rollback or a change to the live product?", "هل يحتاج الإصلاح تراجعاً أو تغييراً في المنتج الحي؟", undefined, undefined, [
        B("no", "لا", [S("step", "It carries on with the fix", "يمضي في الإصلاح")]),
        B("yes", "نعم", [S("step", "It asks you and waits for your yes", "يسألك وينتظر موافقتك")]),
      ]),
      S("step", "It checks that the service has recovered", "يتحقق أن الخدمة تعافت"),
      S("end", "You get the postmortem draft, posted only after your yes", "يصلك مسودة التقرير اللاحق، ولا تُنشر إلا بعد موافقتك"),
    ],
    say: [T("“Open an incident”", "«افتح حادثة»"), T("“Users cannot log in”", "«المستخدمون لا يستطيعون الدخول»")],
    needs: [T("What is broken, and the repo.", "ما المعطل، والمستودع.")],
    rules: [
      T("A school that is down is P0.", "المدرسة المتوقفة هي P0."),
      T("No names or personal data in the incident issue.", "لا أسماء ولا بيانات شخصية في قضية الحادثة."),
      T("It says plainly what it does not know yet, and promises no recovery time it cannot back.", "يقول بوضوح ما لا يعرفه بعد، ولا يعد بزمن تعافٍ لا يستطيع ضمانه."),
    ],
  }),
  ready(ID + "-incidents", "sweep", T("Deploy sweep", "فحص النشر"), T("For one look at every product's deploys, uptime and spend. It only reads.", "لنظرة واحدة على نشر كل منتج وتوفره وتكلفته. يقرأ فقط."), {
    flow: [
      S("start", "You ask for a sweep", "تطلب فحصاً"),
      S("step", "It checks the deploys, uptime and spend of every product", "يفحص النشر والتوفر والتكلفة لكل منتج"),
      S("step", "It marks each product green or red", "يعلّم كل منتج بالأخضر أو الأحمر"),
      S("step", "It puts the red first, each with the one thing to check next", "يضع الأحمر أولاً، وبجانب كل منها أمر واحد يُفحص بعده"),
      S("end", "You get one table. A red item becomes your question.", "يصلك جدول واحد. وأي أحمر يصبح سؤالاً لك."),
    ],
    say: [T("“Deploy sweep”", "«فحص النشر»"), T("“Are the deploys green?”", "«هل النشر سليم؟»")],
    needs: [T("Nothing.", "لا شيء.")],
    rules: [
      T("It deploys, restarts and changes nothing.", "لا ينشر ولا يعيد التشغيل ولا يغيّر شيئاً."),
      T("It never opens an incident alone. It asks you first.", "لا يفتح حادثة من تلقاء نفسه. يسألك أولاً."),
    ],
  }),
  ready(ID + "-incidents", "domain", T("Domain health", "صحة النطاقات"), T("For checking the company domains once. It only reads.", "لفحص نطاقات الشركة مرة واحدة. يقرأ فقط."), {
    flow: [
      S("start", "You ask for a domain check", "تطلب فحص النطاقات"),
      S("step", "It checks expiry, auto-renew, DNS and the mail records", "يفحص الانتهاء والتجديد التلقائي وDNS وسجلات البريد"),
      S("step", "It marks each domain green or red", "يعلّم كل نطاق بالأخضر أو الأحمر"),
      S("end", "You get the table and what to renew or fix first, as a question", "يصلك الجدول وما يُجدَّد أو يُصلح أولاً، على هيئة سؤال"),
    ],
    say: [T("“Domain health”", "«صحة النطاقات»"), T("“Which domains need renewing?”", "«أي نطاق يحتاج تجديداً؟»")],
    needs: [T("Nothing.", "لا شيء.")],
    rules: [
      T("It renews, buys and changes nothing.", "لا يجدّد ولا يشتري ولا يغيّر شيئاً."),
      T("It never prints a key or a password.", "لا يطبع مفتاحاً ولا كلمة مرور أبداً."),
    ],
  }),

  {
    id: `${ID}-success`,
    parent: ID,
    title: T("Success", "نجاح العملاء"),
    lead: T("Success takes a school that said yes from setup to live use.", "نجاح العملاء يأخذ مدرسة قالت نعم من الإعداد حتى الاستخدام الفعلي."),
    blocks: [
      { head: T("Ready requests", "طلبات جاهزة"), cards: [C(`${ID}-success-onboard`, "HeartPulse", "Take a school from yes to live.", "خذ مدرسة من الموافقة إلى التشغيل.")] },
      { head: T("Where it works", "أين يعمل"), items: [T("Repo: hogwarts.", "المستودع: hogwarts.")] },
    ],
  },
  ready(ID + "-success", "onboard", T("Onboard a school", "أدخل مدرسة جديدة"), T("For a school that said yes and needs to go live and start using the product.", "لمدرسة قالت نعم وتحتاج أن تبدأ التشغيل واستخدام المنتج."), {
    flow: [
      S("start", "You give the school's name or its CRM record", "تعطي اسم المدرسة أو سجلها في الـ CRM"),
      S("step", "It reads the school's setup and what past schools needed", "يقرأ إعداد المدرسة وما احتاجته مدارس سابقة"),
      S("step", "It lists each go-live step with an owner and a date", "يسرد كل خطوة تشغيل بمسؤولها وتاريخها"),
      S("step", "It records what the school asks in its first week in the knowledge base", "يسجّل في قاعدة المعرفة ما سألته المدرسة في أسبوعها الأول"),
      S("end", "A go-live checklist, each step done or waiting on a person", "قائمة تشغيل: كل خطوة منجزة أو تنتظر شخصاً"),
    ],
    say: [T("“Onboard a school”", "«أدخل مدرسة جديدة»"), T("“This school said yes”", "«هذه المدرسة قالت نعم»")],
    needs: [T("The school's name or CRM record id.", "اسم المدرسة أو رقم سجلها في الـ CRM."), T("The repo, hogwarts if you do not choose.", "المستودع، وهو hogwarts إن لم تختر.")],
    rules: [
      T("It replies only in the school's own channel, in its language.", "يرد في قناة المدرسة نفسها فقط، وبلغتها."),
      T("It touches production only in the agreed window, after school hours.", "يمسّ الإنتاج في الموعد المتفق عليه فقط، بعد انتهاء الدوام."),
      T("Nothing is sent to the school without a person's yes. No personal data outside the CRM.", "لا يُرسل شيء إلى المدرسة دون موافقة شخص. ولا بيانات شخصية خارج الـ CRM."),
    ],
  }),

  // Loose requests
  ready(ID, "classify", T("Classify a case", "صنّف حالة واردة"), T("For deciding whether an incoming case needs a guide, a change, or both. It only reads.", "لتقرير هل تحتاج حالة واردة دليلاً أو تعديلاً أو كليهما. يقرأ فقط."), {
    flow: [
      S("start", "A case arrives through one of the doors", "تصل حالة من أحد الأبواب"),
      S("step", "It reads the case, with its voice notes, videos and screenshots", "يقرأ الحالة، مع ملاحظاتها الصوتية ومقاطعها ولقطاتها"),
      S("step", "It checks the help guides and the knowledge base", "يراجع أدلة المساعدة وقاعدة المعرفة"),
      S("ask", "What does the case need?", "ماذا تحتاج الحالة؟", undefined, undefined, [
        B("a guide", "دليل", [S("step", "A guide or entry already answers it, so it points there", "دليل أو مدخل يجيب عنها، فيشير إليه")]),
        B("a change", "تعديل", [S("step", "The product is wrong or missing something, so it finds where", "المنتج خاطئ أو ناقص، فيحدد أين")]),
        B("both", "كلاهما", [S("step", "It answers now, and marks the product fix too", "يجيب الآن، ويعلّم إصلاح المنتج أيضاً")]),
      ]),
      S("step", "It writes the work order for the next agent", "يكتب أمر العمل للوكيل التالي"),
      S("end", "You get the verdict, how sure it is, and the order", "يصلك الحكم ودرجة تأكده والأمر"),
    ],
    say: [T("“Classify the case”", "«صنّف الحالة»"), T("“Guide or change?”", "«دليل أو تعديل؟»")],
    needs: [T("The case number.", "رقم الحالة.")],
    rules: [
      T("It only reads. It edits no file, posts nothing and touches no production.", "يقرأ فقط. لا يعدّل ملفاً ولا ينشر شيئاً ولا يمس الإنتاج."),
      T("It never invents a feature. If neither the guides nor the code show it exists, it chooses change.", "لا يخترع ميزة. وإن لم تُظهر الأدلة ولا الشيفرة أنها موجودة اختار تعديلاً."),
      T("No names, numbers, emails or PINs. A person is described by role only.", "لا أسماء ولا أرقام ولا بريد ولا PIN. يوصف الشخص بدوره فقط."),
    ],
  }),
  ready(ID, "pickup", T("My work order", "أمر عملي"), T("For a support work order on GitHub that is assigned to you.", "لأمر عمل في الدعم على GitHub أُسند إليك."), {
    flow: [
      S("start", "You give the link of the order", "تعطي رابط الأمر"),
      S("step", "It reads the order and claims it", "يقرأ الأمر ويستلمه"),
      S("step", "It does what the order asks", "ينفّذ ما يطلبه الأمر"),
      S("step", "It logs the result where the order says", "يسجّل النتيجة حيث يقول الأمر"),
      S("end", "It replies on the issue: what is done, where it stands, what is left", "يرد على القضية: ما تم وأين وصل وما بقي"),
    ],
    say: [T("“My work order”", "«طلب العمل»"), T("“My task”", "«مهمتي»")],
    needs: [T("The link of the issue.", "رابط القضية.")],
    rules: [
      T("It does only what the order says. If it is blocked, it says so on the issue.", "ينفّذ ما يقوله الأمر فقط. وإن تعذّر العمل قال ذلك على القضية."),
      T("No names, numbers or personal data on the issue.", "لا أسماء ولا أرقام ولا بيانات شخصية على القضية."),
      T("Anything addressed to a person is a draft that waits for the owner's explicit yes.", "كل ما يوجَّه إلى شخص مسودة تنتظر موافقة المالك الصريحة."),
    ],
  }),
]
