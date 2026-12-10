// docs/stations/department/support-desk: the Support folder's desk part: its page and ready requests.
// Written from kun/departments/support/pack.json and its formulas.
import type { Page } from "../../config.ts"
import { B, C, ready, S, T } from "../helpers.ts"

const ID = "order-department-support"

export const SUPPORT_DESK: Page[] = [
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
]
