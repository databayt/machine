// docs/gabriel — a station of the orderchain: the first layer, the split into steps, and the approval rule.
import type { Page } from "../config.ts"
import { B, C, S, T } from "./helpers.ts"

export const GABRIEL: Page[] = [
  {
    id: "order-gabriel",
    parent: "order",
    title: T("Gabriel", "جبريل"),
    lead: T(
      "Gabriel is the planner and the messenger. It reads a first message, splits a big ask into steps, and holds some steps for the owner's yes.",
      "جبريل هو المخطِّط والرسول. يقرأ الرسالة الأولى، ويقسّم الطلب الكبير إلى خطوات، ويحجز بعض الخطوات لموافقة المالك.",
    ),
    blocks: [
      {
        head: T("Inside Gabriel", "داخل جبريل"),
        cards: [
          C("order-gabriel-front", "Cpu", "A small model reads your first message.", "نموذج صغير يقرأ رسالتك الأولى."),
          C("order-gabriel-split", "Split", "A big ask becomes steps you can open.", "الطلب الكبير يصير خطوات يمكنك فتحها."),
          C("order-gabriel-approval", "ShieldCheck", "Six kinds of action wait for the owner.", "ست فئات من الإجراءات تنتظر المالك."),
        ],
      },
      {
        head: T("From a first message to its steps", "من الرسالة الأولى إلى خطواتها"),
        flow: [
          S("start", "The gate passes on a first message", "تمرّر البوابة رسالة أولى"),
          S("step", "The first layer reads it before any agent runs", "تقرؤها الطبقة الأولى قبل أن يعمل أي وكيل"),
          S("ask", "Is it one department's work, or several?", "هل هي عمل قسم واحد أم عدة أقسام؟", undefined, undefined, [
            B("one", "واحد", [S("end", "It goes straight to the department, never split", "تذهب مباشرة إلى القسم دون تقسيم")]),
            B("several", "عدة", [S("step", "Gabriel shows a plan: a parent issue and up to 8 steps", "يعرض جبريل خطة: قضية أماً وحتى 8 خطوات")]),
          ]),
          S("step", "Nothing opens until you press Accept and run, or Open issues only", "لا يُفتح شيء حتى تضغط «اقبل وشغّل» أو «افتح المشكلات فقط»"),
          S("ask", "Is a step one of the six kinds that need the owner?", "هل الخطوة من الفئات الست التي تحتاج المالك؟", undefined, undefined, [
            B("yes", "نعم", [S("step", "It is held until the owner says yes", "تُحجز حتى يقول المالك نعم")]),
            B("no", "لا", [S("step", "It runs on its own lane", "تعمل على مسارها")]),
          ]),
          S("end", "The parent closes when all its steps close", "يُغلق الأب حين تُغلق كل خطواته"),
        ],
      },
      {
        head: T("Good to know", "للعلم"),
        items: [
          T("In: a new chat's first message, an ask typed into gabriel plan, or an issue labelled queue.", "يدخل: الرسالة الأولى في محادثة جديدة، أو طلب في gabriel plan، أو قضية موسومة queue."),
          T("Out: a message with more detail, a reply to small talk, a Split into steps card, or issues you chose to open.", "يخرج: رسالة بتفاصيل أكثر، أو رد على حديث عابر، أو بطاقة «قسّمها إلى خطوات»، أو قضايا اخترت فتحها."),
          T("Plan next runs one step per call. The app calls it again after each step once you press Accept and run. The maintain tick never does.", "يشغّل plan next خطوة واحدة في كل استدعاء. ويستدعيه التطبيق بعد كل خطوة متى ضغطت «اقبل وشغّل». أما نبضة الصيانة فلا تفعل ذلك."),
          T("To look without opening anything, run gabriel plan --dry with an ask.", "للاطلاع دون فتح شيء، شغّل gabriel plan --dry مع طلب."),
        ],
      },
    ],
  },
  {
    id: "order-gabriel-front",
    parent: "order-gabriel",
    title: T("Front", "الواجهة"),
    lead: T(
      "Two small models can read your first message before any agent starts: Claude Haiku 5.5 on Kun's server, and a 2B model on this computer.",
      "نموذجان صغيران يستطيعان قراءة رسالتك الأولى قبل أن يبدأ أي وكيل: Claude Haiku 5.5 على خادم كُن، ونموذج 2B على هذا الجهاز.",
    ),
    blocks: [
      {
        head: T("The path of a first message", "مسار الرسالة الأولى"),
        flow: [
          S("start", "You send the first message of a new chat", "ترسل الرسالة الأولى في محادثة جديدة", "chat/use-chat-send.ts currentFront"),
          S("ask", "Did the gate leave something open?", "هل تركت البوابة شيئاً مفتوحاً؟", "front/stage.rs gate_left_open", undefined, [
            B("no", "لا", [S("end", "No small model is asked. The run starts", "لا يُسأل أي نموذج صغير. ويبدأ التشغيل", "front/stage.rs apply")]),
            B("yes", "نعم", [S("step", "Your setting picks who reads it: Haiku 5.5, the 2B, or both", "يحدد إعدادك من يقرؤها: Haiku 5.5 أو 2B أو الاثنان", "front/choice.ts chooseSource")]),
          ]),
          S("ask", "What does it decide?", "ماذا يقرر؟", "front/stage.rs apply", undefined, [
            B("small talk", "حديث عابر", [S("end", "It answers, and no agent starts", "يجيب، ولا يبدأ أي وكيل")]),
            B("several jobs", "عدة مهام", [S("end", "The Split into steps card opens", "تُفتح بطاقة «قسّمها إلى خطوات»")]),
            B("not sure", "غير متأكد", [S("step", "Nothing changes", "لا يتغير شيء")]),
            B("one job", "مهمة واحدة", [S("step", "It fills in the department and the route", "يملأ القسم والمسار")]),
          ]),
          S("end", "The agent starts", "يبدأ الوكيل", "chat/trace-fold.ts traceFront"),
        ],
      },
      {
        head: T("When Haiku cannot be reached", "حين يتعذّر الوصول إلى Haiku"),
        flow: [
          S("start", "Haiku is the chosen reader", "Haiku هو القارئ المختار", "front/choice.ts haikuFirst"),
          S("ask", "Is Haiku connected?", "هل Haiku متصل؟", undefined, undefined, [
            B("yes", "نعم", [S("end", "Haiku decides", "يقرر Haiku")]),
            B("no", "لا", [
              S("ask", "Is the 2B ready on this computer?", "هل نموذج 2B جاهز على هذا الجهاز؟", undefined, undefined, [
                B("yes", "نعم", [S("end", "The 2B decides, and Haiku is left alone for 60 seconds", "يقرر 2B، ويُترك Haiku 60 ثانية")]),
                B("no", "لا", [S("end", "The message goes on without a small model", "تمضي الرسالة دون نموذج صغير")]),
              ]),
            ]),
          ]),
        ],
      },
      {
        head: T("The two models", "النموذجان"),
        items: [
          T("Haiku 5.5: Claude's small model on Kun's server. It decides, and writes a short brief when your words are few.", "Haiku 5.5: نموذج Claude الصغير على خادم كُن. يقرر، ويكتب موجزاً قصيراً حين تكون كلماتك قليلة."),
          T("2B: a free 1.6 GB model on this computer. It only decides, and your message stays here.", "2B: نموذج مجاني بحجم 1.6 جيجابايت على هذا الجهاز. يقرر فقط، وتبقى رسالتك هنا."),
        ],
      },
      {
        head: T("Choose who reads", "اختر من يقرأ"),
        lines: [T("Settings, General, Quick read of my first message.", "الإعدادات، عام، «قراءة سريعة لرسالتي الأولى».")],
        items: [
          T("Haiku: the default. If it is not connected and the 2B is ready, the 2B decides that message.", "Haiku: الافتراضي. وإن لم يكن متصلاً وكان 2B جاهزاً، يقرر 2B تلك الرسالة."),
          T("This computer: the 2B alone. Haiku is never asked.", "هذا الجهاز: نموذج 2B وحده. لا يُسأل Haiku أبداً."),
          T("Both: the 2B reads first, and Haiku helps when the 2B is unsure or slow.", "الاثنان: يقرأ 2B أولاً، ويساعد Haiku حين لا يكون 2B متأكداً أو يكون بطيئاً."),
          T("Off: no small model reads it.", "إيقاف: لا يقرؤها أي نموذج صغير."),
        ],
      },
      {
        head: T("Limits", "الحدود"),
        items: [
          T("It reads only the first message of a chat to Kun, up to 6,000 characters. The gate's own choice always stands.", "لا يقرأ إلا الرسالة الأولى في محادثة إلى كُن، وحتى 6,000 حرف. واختيار البوابة يبقى دائماً."),
          T("Passwords and keys are hidden before anything goes to Haiku.", "تُخفى كلمات المرور والمفاتيح قبل إرسال أي شيء إلى Haiku."),
          T("If a model is too slow or fails, your message goes on without it. Haiku gets 12 seconds, the 2B 20.", "إن تأخر نموذج أو فشل تمضي رسالتك بدونه. يُمهَل Haiku 12 ثانية و2B عشرين."),
          T("Haiku has a shared monthly budget and 200 reads a day for each person. The 2B needs about 3 GB of free memory.", "لـ Haiku ميزانية شهرية مشتركة و200 قراءة يومياً لكل شخص. ويحتاج 2B إلى نحو 3 جيجابايت من الذاكرة الفارغة."),
          T("The folded line under an answer shows who read your message.", "السطر المطوي تحت الإجابة يبيّن من قرأ رسالتك."),
        ],
      },
    ],
  },
  {
    id: "order-gabriel-split",
    parent: "order-gabriel",
    title: T("Split", "التقسيم"),
    lead: T(
      "An ask that spans several departments becomes a plan: a parent issue and up to 8 steps, shown to you first. Nothing opens until you press Accept and run, or Open issues only.",
      "الطلب الذي يمتد على عدة أقسام يصير خطة: قضية أماً وحتى 8 خطوات، تُعرض عليك أولاً. ولا يُفتح شيء حتى تضغط «اقبل وشغّل» أو «افتح المشكلات فقط».",
    ),
    blocks: [
      {
        head: T("From ask to opened issues", "من الطلب إلى القضايا المفتوحة"),
        flow: [
          S("start", "You send an ask that spans several departments", "ترسل طلباً يمتد على عدة أقسام", "gabriel/plan-card.tsx PlanCard"),
          S("step", "A preview is made and saved on this computer", "يُعدّ عرض مسبق ويُحفظ على هذا الجهاز", "gabriel/actions.rs gabriel_plan"),
          S("step", "Steps are proposed, then checked by code", "تُقترح الخطوات ثم تفحصها الشيفرة", "front/mod.rs split_steps"),
          S("step", "The card lists each step and which need your yes", "تسرد البطاقة كل خطوة وما يحتاج موافقتك"),
          S("ask", "Do you accept the plan?", "هل تقبل الخطة؟", "gabriel/actions.ts gabrielOpen", undefined, [
            B("no", "لا", [S("end", "You cancel. Nothing was opened", "تلغي. ولم يُفتح شيء")]),
            B("yes", "نعم", [S("step", "The previewed steps are replayed, with no second model call", "تُعاد الخطوات المعروضة بلا استدعاء نموذج ثانٍ", "gabriel/actions.rs gabriel_open")]),
          ]),
          S("step", "The public guard checks the ask and every step", "يفحص الحارس العام الطلب وكل خطوة"),
          S("step", "The parent opens once, then each step in its own repo", "يُفتح الأب مرة واحدة، ثم كل خطوة في مستودعها"),
          S("end", "The saved preview is deleted, so it cannot open twice", "يُحذف العرض المحفوظ فلا يُفتح مرتين"),
        ],
      },
      {
        head: T("When an ask is split", "متى يُقسَّم الطلب"),
        items: [
          T("Machine chat: the first message addresses two or more departments, or hands parts to several people. A link under the first answer opens the card.", "محادثة Machine: تخاطب الرسالة الأولى قسمين أو أكثر، أو توزّع أجزاء على عدة أشخاص. ويفتح رابط تحت الجواب الأول البطاقة."),
          T("Private chats are never offered a plan, because steps open as issues that are mostly public.", "المحادثات الخاصة لا تُعرض عليها خطة أبداً، لأن الخطوات تُفتح كقضايا معظمها عام."),
          T("An issue open in the app shows the same card, but each step is a button that starts it.", "قضية مفتوحة في التطبيق تُظهر البطاقة نفسها، لكن كل خطوة زر يبدؤها."),
          T("The terminal splits when someone runs gabriel plan. The queue never splits: a queue issue runs as one task.", "تقسّم الطرفية حين يشغّل أحد gabriel plan. والطابور لا يقسّم أبداً: قضية queue تُنفَّذ كمهمة واحدة."),
        ],
      },
      {
        head: T("The planning call and its checks", "استدعاء التخطيط وفحوصه"),
        items: [
          T("One call on the judge lane. A lane set to a Fable model is refused, because Fable runs only in attended sessions.", "استدعاء واحد على مسار الحكم. ويُرفض مسار بنموذج Fable لأن Fable يعمل فقط في الجلسات المرافَقة."),
          T("At most 8 steps, each with one lane and one piece of evidence. No publish, deploy, spend, message or delete step unless the ask names it.", "8 خطوات كحد أقصى، لكل منها مسار واحد ودليل واحد. ولا خطوة نشر أو صرف أو مراسلة أو حذف ما لم يسمّها الطلب."),
          T("Code checks every step: a known department, a valid lane (never the judge lane), and dependencies that exist and never loop.", "تفحص الشيفرة كل خطوة: قسم معروف، ومسار صالح (وليس مسار الحكم)، واعتماديات موجودة لا تدور في حلقة."),
        ],
      },
      {
        head: T("After it is open", "بعد الفتح"),
        items: [
          T("The card shows each step's state: closed, needs the owner, running, in review, blocked or ready.", "تُظهر البطاقة حالة كل خطوة: مغلقة أو تحتاج المالك أو قيد التنفيذ أو قيد المراجعة أو متوقفة أو جاهزة."),
          T("Accept and run does the steps one after another. Leaving the chat does not stop them. Stop ends the running one.", "يشغّل «اقبل وشغّل» الخطوات واحدة بعد أخرى. ومغادرة المحادثة لا توقفها. ويُنهي «إيقاف» الخطوة العاملة."),
          T("If you close the app, the running step finishes and no other starts.", "إن أغلقت التطبيق انتهت الخطوة العاملة ولم تبدأ غيرها."),
          T("The chat's mode is the limit. Plan mode opens the issues only, ask first and accept edits wait for a press before each step, auto and bypass run through.", "وضع المحادثة هو الحد. وضع الخطة يفتح القضايا فقط، والسؤال أولاً وقبول التعديلات ينتظران ضغطة قبل كل خطوة، والتلقائي والتجاوز يكملان حتى النهاية."),
          T("A finished step is judged at once: its box is ticked, its commit is there and CI is green. If not, the run stops and the card says what is missing.", "يُحكم على الخطوة المنتهية فوراً: خانتها مؤشرة، والتزامها موجود، وفحوص CI ناجحة. وإلا توقف التشغيل وتقول البطاقة ما الناقص."),
          T("A parent closes when all its steps close. Plan sweep does it on every maintain tick.", "يُغلق الأب حين تُغلق كل خطواته. ويفعل plan sweep ذلك في كل نبضة صيانة."),
        ],
      },
    ],
  },
  {
    id: "order-gabriel-approval",
    parent: "order-gabriel",
    title: T("Approval", "الموافقة"),
    lead: T(
      "Six kinds of action always wait for the owner's yes. The rule is checked three times: when a plan is made, when an ask enters the queue, and while an agent runs.",
      "ست فئات من الإجراءات تنتظر دائماً موافقة المالك. وتُفحص القاعدة ثلاث مرات: حين تُصنع الخطة، وحين يدخل الطلب الطابور، وأثناء عمل الوكيل.",
    ),
    blocks: [
      {
        head: T("The queue", "الطابور"),
        flow: [
          S("start", "A teammate files an ask as an issue labelled queue", "يفتح زميل طلباً كقضية موسومة queue"),
          S("ask", "Does the author have write access to the repo?", "هل لدى كاتب الطلب صلاحية كتابة على المستودع؟", undefined, undefined, [
            B("no", "لا", [S("fail", "Refused: the queue is for the team", "يُرفض: الطابور للفريق")]),
            B("yes", "نعم", [S("step", "The ask is checked against the six rules", "يُفحص الطلب مقابل القواعد الست")]),
          ]),
          S("ask", "Does it match one of the six rules?", "هل يطابق إحدى القواعد الست؟", undefined, undefined, [
            B("yes", "نعم", [S("fail", "Refused, naming the rule. Only the owner may do it", "يُرفض مع تسمية القاعدة. فهو من شأن المالك وحده")]),
            B("no", "لا", [S("step", "Gabriel posts a fingerprint of the ask and waits", "ينشر جبريل بصمة للطلب وينتظر")]),
          ]),
          S("ask", "Did the owner comment yes or «نعم», with the ask unedited?", "هل علّق المالك «yes» أو «نعم» دون تعديل الطلب؟", undefined, undefined, [
            B("no", "لا", [S("end", "It waits. Editing the ask voids an earlier yes", "ينتظر. وتعديل الطلب يُبطل أي موافقة سابقة")]),
            B("declined", "رفض", [S("fail", "The owner declined", "رفض المالك")]),
            B("yes", "نعم", [S("step", "The daily cap is checked: at most 5 runs a day", "يُفحص السقف اليومي: 5 تشغيلات يومياً على الأكثر")]),
          ]),
          S("step", "It runs on its lane, capped at build unless the yes names one", "يعمل على مساره، بسقف build ما لم يسمِّ الرد مساراً"),
          S("end", "Each run has at most 40 turns and 30 minutes", "لكل تشغيل 40 دوراً و30 دقيقة على الأكثر"),
        ],
      },
      {
        head: T("The six rules", "القواعد الست"),
        items: [
          T("Unattended work may read, build, test, draft, and commit and push to main after green.", "العمل دون مرافقة يستطيع القراءة والبناء والاختبار والصياغة، والإيداع والدفع إلى main بعد النجاح."),
          T("These always wait for the owner: production deploys, publishing, spending, messages to a person, deleting data, and model or billing changes.", "هذه تنتظر المالك دائماً: النشر إلى الإنتاج، والنشر العلني، والصرف، والرسائل إلى شخص، وحذف البيانات، وتغيير النموذج أو الفوترة."),
        ],
      },
      {
        head: T("Where it is checked", "أين تُفحص"),
        items: [
          T("Planning: a matching step is held for the owner and never picked.", "التخطيط: الخطوة المطابقة تُحجز للمالك ولا تُختار أبداً."),
          T("The queue: a matching ask is refused before it runs, with the rule named.", "الطابور: يُرفض الطلب المطابق قبل أن يعمل، مع تسمية القاعدة."),
          T("Running: a guard blocks matching commands. If the rule cannot be read, an unattended run is blocked.", "التشغيل: يحجب حارس الأوامر المطابقة. وإن تعذّرت قراءة القاعدة يُحجب التشغيل دون مرافقة."),
          T("An attended session is untouched: the person at the keyboard is the gate.", "والجلسة المرافَقة لا تُمسّ: فالشخص أمام لوحة المفاتيح هو البوابة."),
        ],
      },
      {
        head: T("The owner's yes and the lanes", "موافقة المالك والمسارات"),
        items: [
          T("The yes is a comment from the owner starting with yes or «نعم». It is the only approval, and adding judge also grants the judge lane.", "الموافقة تعليق من المالك يبدأ بـ yes أو «نعم». وهي الموافقة الوحيدة، وإضافة judge تمنح مسار judge أيضاً."),
          T("A plan cannot ask for the judge lane.", "لا تستطيع الخطة طلب مسار judge."),
          T("Any lane on a Fable model is refused, because Fable runs only in attended sessions.", "يُرفض أي مسار بنموذج Fable، لأن Fable يعمل فقط في الجلسات المرافَقة."),
        ],
      },
    ],
  },
]
