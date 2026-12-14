// docs/stations/support-chart — the Support line as long charts, one per station: every card cites the code that does it (pure.test.ts checks
// that it is there) and the model that runs (none: plain code). A card of kun's scripts or of hogwarts cites its issue instead of a file.
// Change a step of the line: change it here, and its dialog in support-detail-*.ts. Cards that cite code of the other agent's views are
// marked "forward" in the report of databayt/machine#137.
import type { FlowStep, Phase, Status } from "../config.ts"
import { B, K, Q, T } from "./helpers.ts"

/** A card with a status: `gap` (known broken today) or `planned` (not built or switched off). */
const mark = (step: FlowStep, status: Status): FlowStep => ({ ...step, status })

// ---- 1. Doors ----
export const DOORS_CHART: Phase[] = [
  {
    head: T("1. A person asks", "1. شخص يسأل"),
    steps: [
      K("Someone at a school needs help", "شخص في مدرسة يحتاج مساعدة", ["A teacher, a parent or an admin, in their own words and language.", "معلم أو ولي أمر أو إداري، بكلماته ولغته."], "kun#277", "none", "start"),
      Q("Which door do they use?", "من أي باب يدخلون؟", [
        B("report", "البلاغ", [K("The report dialog", "نافذة البلاغ", ["A button inside the school's app. The person writes, and may add a picture or a recording.", "زر داخل تطبيق المدرسة. يكتب الشخص، وقد يضيف صورة أو تسجيلاً."], "support/view.ts isInAppDoor")]),
        B("chatbot", "المساعد", [K("The chatbot", "المساعد الآلي", ["It answers from the guides at once. A question it cannot settle becomes an item.", "يجيب من الأدلة فوراً. والسؤال الذي لا يحسمه يصير عنصراً."], "hogwarts#600")]),
        B("WhatsApp", "واتساب", [K("A WhatsApp group", "مجموعة واتساب", ["The school's own groups. Kun reads them and answers only in the reply group.", "مجموعات المدرسة نفسها. يقرؤها كُن ولا يجيب إلا في مجموعة الردود."], "support/reader.rs whatsapp_db")]),
      ]),
      K("The help center answers first", "مركز المساعدة يجيب أولاً", ["Guides in Arabic and English, found by the chatbot and by people. A guide that solves it ends the case.", "أدلة بالعربية والإنجليزية، يجدها المساعد والناس. والدليل الذي يحل المشكلة ينهي الحالة."], "kun#277"),
    ],
  },
  {
    head: T("2. One item", "2. عنصر واحد"),
    steps: [
      K("Every door writes one SupportItem", "كل باب يكتب عنصر دعم واحداً", ["Report and chatbot items are written by hogwarts itself: text, door, sender role, language, media.", "عناصر البلاغ والمساعد يكتبها hogwarts نفسه: النص والباب ودور المرسل واللغة والوسائط."], "kun#277"),
      Q("Is it a WhatsApp message?", "هل هي رسالة واتساب؟", [
        B("no", "لا", [K("It waits in the inbox", "ينتظر في صندوق الوارد", ["Served by the hogwarts API. A read marks it read, and nothing else changes.", "تقدمه واجهة hogwarts. والقراءة تعلّمه مقروءاً ولا يتغير غير ذلك."], "kun#277", "none", "end")]),
        B("yes", "نعم", [K("Only this Mac can see it", "هذا الحاسوب وحده يراها", ["Kun reads WhatsApp Desktop's own chat file, read-only. Nothing is sent to a server.", "يقرأ كُن ملف محادثات WhatsApp Desktop نفسه، للقراءة فقط. ولا يُرسل شيء إلى خادم."], "support/reader.rs whatsapp_db")]),
      ]),
    ],
  },
  {
    head: T("3. Reading WhatsApp", "3. قراءة واتساب"),
    steps: [
      Q("May Kun read the chat file?", "هل يستطيع كُن قراءة ملف المحادثات؟", [
        B("no", "لا", [mark(K("Full Disk Access is missing", "ينقص إذن الوصول الكامل للقرص", ["macOS refuses the read. Reading has been broken since 12-01 until you grant it.", "يرفض macOS القراءة. وتعطلت القراءة منذ 12-01 حتى تمنح الإذن."], "support/reader_status.rs status_of", "none", "fail"), "gap")]),
        B("yes", "نعم", [K("New messages are read", "تُقرأ الرسائل الجديدة", ["Only the groups of the school's config; the parents' group stays read-only.", "مجموعات إعداد المدرسة فقط؛ وتبقى مجموعة أولياء الأمور للقراءة فقط."], "support/reader_status.rs groups_of")]),
      ]),
      K("Voice notes become text", "الملاحظات الصوتية تصير نصاً", ["ffmpeg and mlx_whisper on this Mac. The sound never leaves it.", "ffmpeg وmlx_whisper على هذا الحاسوب. ولا يخرج الصوت منه."], "kun#277", "none", "end"),
    ],
  },
]

// ---- 2. Inbox ----
export const INBOX_CHART: Phase[] = [
  {
    head: T("1. The pull", "1. السحب"),
    steps: [
      K("A job runs every 5 minutes", "مهمة تعمل كل 5 دقائق", ["support:ingest in the run ledger. Its health shows in the Jobs tab.", "المهمة support:ingest في سجل التشغيل. وتظهر صحتها في تبويب المهام."], "support/view.ts JOBS", "none", "start"),
      K("It asks the hogwarts inbox", "تسأل صندوق وارد hogwarts", ["New items since the last cursor. A door that is switched off is reported as off, not as a failure.", "العناصر الجديدة منذ آخر مؤشر. والباب المعطَّل يُعلن متوقفاً لا فاشلاً."], "kun#277"),
      Q("Is the item new?", "هل العنصر جديد؟", [
        B("no", "لا", [K("It is skipped", "يُتجاوز", ["The cursor already passed it.", "تجاوزه المؤشر."], "kun#277", "none", "end")]),
        B("yes", "نعم", [K("A case is opened, its text masked", "تُفتح حالة ويُقنَّع نصها", ["Names, numbers and PINs are scrubbed. The raw text stays in a private file on this Mac.", "تُمسح الأسماء والأرقام وPIN. ويبقى النص الأصلي في ملف خاص على هذا الحاسوب."], "kun#277")]),
      ]),
    ],
  },
  {
    head: T("2. Reading the media", "2. قراءة الوسائط"),
    steps: [
      K("Voice and video become text", "الصوت والفيديو يصيران نصاً", ["Downloaded from fresh links, then transcribed on this Mac.", "تُنزَّل من روابط جديدة ثم تُفرَّغ على هذا الحاسوب."], "support/view.ts mediaSummary"),
      K("Screenshots are described", "تُوصف اللقطات", ["A small model describes what is on the screen, so the case has words to search.", "نموذج صغير يصف ما على الشاشة، فيصير للحالة كلمات يُبحث بها."], "kun#277"),
      K("The reading is saved privately", "تُحفظ القراءة بسرية", ["Under the case, on this Mac only. The app shows it when you open the case.", "تحت الحالة، على هذا الحاسوب فقط. ويعرضها التطبيق حين تفتح الحالة."], "support/actions.rs support_reading"),
    ],
  },
  {
    head: T("3. In the app", "3. في التطبيق"),
    steps: [
      K("Reading is yours to switch on", "تشغيل القراءة بيدك", ["A switch in the app turns the WhatsApp reader on or off.", "مفتاح في التطبيق يشغّل قارئ واتساب أو يوقفه."], "support/reader.rs set_reading_in"),
      K("The reader checks itself in the background", "القارئ يفحص نفسه في الخلفية", ["It runs only when the gates allow: this Mac, a signed-in school, the file readable.", "يعمل حين تسمح الشروط فقط: هذا الحاسوب ومدرسة مسجلة والملف مقروء."], "support/reader.rs background"),
      K("A banner says what is wrong", "شريط يقول ما الخلل", ["Access refused, reader off or a stale reading, in plain words.", "إذن مرفوض أو قارئ متوقف أو قراءة قديمة، بكلمات واضحة."], "support/reader_status.rs status_of", "none", "end"),
    ],
  },
]

// ---- 3. Triage ----
export const TRIAGE_CHART: Phase[] = [
  {
    head: T("1. A first look", "1. نظرة أولى"),
    steps: [
      K("A new case waits at ingest", "حالة جديدة تنتظر عند الاستقبال", ["Its text is masked and its media read, or given up on.", "نصها مقنّع ووسائطها مقروءة أو تُرك أمرها."], "support/view.ts STAGES", "none", "start"),
      K("Keywords look first", "الكلمات المفتاحية أولاً", ["Plain code, no model. It matches the words against the guides and the knowledge base.", "شيفرة عادية بلا نموذج. تطابق الكلمات مع الأدلة وقاعدة المعرفة."], "support/keywords.rs derive_keywords"),
      Q("Does a guide or a live answer fit?", "هل يناسبها دليل أو جواب حي؟", [
        B("yes", "نعم", [K("The case is a guide", "الحالة دليل", ["No model call. It goes straight to the draft.", "بلا نداء نموذج. وتذهب مباشرة إلى المسودة."], "support/view-words.ts verdictLabel", "none", "end")]),
        B("no", "لا", [K("Haiku reads the case", "Haiku يقرأ الحالة", ["The formula support.desk.classify, on masked text, in one call.", "الصيغة support.intake.classify، على نص مقنّع، في نداء واحد."], "kun#341")]),
      ]),
    ],
  },
  {
    head: T("2. The verdict", "2. الحكم"),
    steps: [
      Q("Guide, change or both?", "دليل أم تعديل أم كلاهما؟", [
        B("guide", "دليل", [K("An answer exists", "الجواب موجود", ["It points to the guide or entry, then goes to the draft.", "يشير إلى الدليل أو المدخل ثم يذهب إلى المسودة."], "support/view-words.ts verdictLabel")]),
        B("change", "تعديل", [K("The product needs a change", "المنتج يحتاج تعديلاً", ["A work order with the links only goes to the diagnose stage.", "أمر عمل بالروابط فقط يذهب إلى مرحلة التشخيص."], "kun#341")]),
        B("both", "كلاهما", [K("Answer now and mark the fix", "أجب الآن وعلّم الإصلاح", ["The person gets the guide today, and the product fix is tracked.", "ينال الشخص الدليل اليوم، ويُتابَع إصلاح المنتج."], "kun#341")]),
      ]),
      K("Three tries, then a person", "ثلاث محاولات ثم شخص", ["A case that cannot be classified waits on a human instead of looping.", "الحالة التي لا تُصنَّف تنتظر شخصاً بدل أن تدور."], "support/view.ts waitingCases"),
    ],
  },
  {
    head: T("3. What the app shows", "3. ما يعرضه التطبيق"),
    steps: [
      K("The door and the verdict", "الباب والحكم", ["Each case card says where it came from and what it needs.", "تقول بطاقة كل حالة من أين جاءت وما تحتاجه."], "support/view-words.ts doorLabel"),
      K("The deadline clock", "ساعة الموعد", ["Tightest deadline first. A case close to it is marked at risk.", "الأقرب موعداً أولاً. والقريبة منه تُعلَّم بأنها في خطر."], "support/view.ts slaOf"),
      K("The cases waiting for you", "الحالات التي تنتظرك", ["The Waiting tab lists only what a person must decide.", "يعرض تبويب الانتظار ما يجب أن يقرره شخص فقط."], "support/cases.tsx Waiting", "none", "end"),
    ],
  },
]

// ---- 4. Diagnose ----
export const DIAGNOSE_CHART: Phase[] = [
  {
    head: T("1. Find the cause", "1. اعرف السبب"),
    steps: [
      K("A change case reaches diagnose", "حالة تعديل تصل إلى التشخيص", ["The work order and the reading, nothing else.", "أمر العمل والقراءة، لا غير."], "support/view.ts STAGES", "none", "start"),
      K("A playbook is chosen", "يُختار دليل عمل", ["An open model picks it from the case; a read-only probe checks the pick.", "نموذج مفتوح يختاره من الحالة، وفحص للقراءة فقط يتحقق منه."], "kun#341"),
      K("The probe reads production", "الفحص يقرأ الإنتاج", ["Read-only, with a role that cannot write. Never during the school day for heavy reads.", "للقراءة فقط بدور لا يكتب. ولا قراءات ثقيلة أثناء اليوم الدراسي."], "kun#277"),
      Q("Does the cause need a write?", "هل يحتاج السبب إلى كتابة؟", [
        B("no", "لا", [K("The answer goes to the draft", "الجواب يذهب إلى المسودة", ["A guide or a short explanation.", "دليل أو شرح قصير."], "support/view.ts STAGES", "none", "end")]),
        B("yes", "نعم", [K("A fix is proposed", "يُقترح إصلاح", ["One of four verbs: place a student, move classes, set a role, first login.", "أحد أربعة أفعال: إلحاق طالب أو نقل حصص أو تعيين دور أو أول دخول."], "support/send_config.rs FIX_VERBS")]),
      ]),
    ],
  },
  {
    head: T("2. A fix with a gate", "2. إصلاح له بوابة"),
    steps: [
      K("A dry run shows the counts", "تشغيل تجريبي يعرض الأعداد", ["How many rows would change, before anything does.", "كم صفاً سيتغير قبل أن يتغير شيء."], "support/send.rs fix_dry"),
      K("You read the proposal in the app", "تقرأ الاقتراح في التطبيق", ["In plain words, with the names masked. It carries a hash of what you saw.", "بكلمات واضحة وبأسماء مقنّعة. ويحمل رمزاً لما رأيته."], "support/view-words.ts fixSentence"),
      Q("Do you say apply?", "هل تقول نفّذ؟", [
        B("no", "لا", [K("Nothing changes", "لا يتغير شيء", ["The proposal stays until you decide or cancel it.", "يبقى الاقتراح حتى تقرر أو تلغيه."], "support/send.rs cancel", "none", "end")]),
        B("yes", "نعم", [K("A backup, then the write", "نسخة احتياطية ثم الكتابة", ["Apply needs the hash of the dry run, inside its time window.", "التنفيذ يحتاج رمز التشغيل التجريبي، ضمن مهلته."], "support/send.rs fix_apply")]),
      ]),
      K("Apply waits for a quiet hour", "التنفيذ ينتظر ساعة هادئة", ["Only with the dry run's hash, inside the production window, and with no class live.", "فقط برمز التشغيل التجريبي، وضمن نافذة الإنتاج، ودون حصة مباشرة."], "support/verdict.rs apply_gate", "none", "end"),
    ],
  },
]

// ---- 5. Draft ----
export const DRAFT_CHART: Phase[] = [
  {
    head: T("1. Write the reply", "1. اكتب الرد"),
    steps: [
      K("A case needs an answer", "حالة تحتاج جواباً", ["From triage as a guide, or from diagnose with its cause.", "من الفرز دليلاً، أو من التشخيص مع سببه."], "support/view.ts STAGES", "none", "start"),
      Q("Is there a live knowledge entry?", "هل يوجد مدخل معرفة حي؟", [
        B("no", "لا", [K("It is marked as needing a person", "تُعلَّم بأنها تحتاج شخصاً", ["No guess is written. It becomes your question.", "لا يُكتب تخمين. وتصير سؤالاً لك."], "support/view.ts waitingCases", "none", "end")]),
        B("yes", "نعم", [K("An open model drafts the reply", "نموذج مفتوح يصيغ الرد", ["A free or open-weight model, on masked text only, in the person's language.", "نموذج مجاني أو مفتوح، على نص مقنّع فقط، بلغة الشخص."], "kun#341")]),
      ]),
      K("The words are masked first", "تُقنَّع الكلمات أولاً", ["Only words from the approved word list and the help guides leave this Mac.", "لا يخرج من هذا الحاسوب إلا كلمات القائمة المعتمدة والأدلة."], "kun#341"),
    ],
  },
  {
    head: T("2. Held for you", "2. محجوز لك"),
    steps: [
      K("The draft waits at the send gate", "المسودة تنتظر عند بوابة الإرسال", ["Marked not sent. You read it beside the case.", "معلَّمة بأنها لم تُرسل. تقرؤها بجانب الحالة."], "support/draft-gate.tsx DraftGate"),
      K("You can edit it", "يمكنك تعديلها", ["It opens in your editor; the gate sees the new text.", "تُفتح في محررك، وترى البوابة النص الجديد."], "support/actions.rs support_edit"),
      Q("Does the case come from WhatsApp?", "هل الحالة من واتساب؟", [
        B("no", "لا", [K("It is not sent from this Mac", "لا يُرسل من هذا الحاسوب", ["Report and chatbot cases are answered through their own door, never through WhatsApp.", "تُجاب حالات البلاغ والمساعد عبر بابها، لا عبر واتساب."], "support/view.ts canSendHere", "none", "end")]),
        B("yes", "نعم", [K("It goes to the send gate", "يذهب إلى بوابة الإرسال", ["The next station.", "المحطة التالية."], "support/view.ts canSendHere", "none", "end")]),
      ]),
    ],
  },
]

// ---- 6. Send gate ----
export const SEND_CHART: Phase[] = [
  {
    head: T("1. A person decides", "1. شخص يقرر"),
    steps: [
      K("A draft is ready to send", "مسودة جاهزة للإرسال", ["Stage send, with a draft file and a WhatsApp door.", "مرحلة الإرسال، بملف مسودة وباب واتساب."], "support/view.ts sendPhase", "none", "start"),
      K("Preview runs the checks", "المعاينة تجري الفحوص", ["send.mjs checks the target without sending. Up to its own time limit.", "يفحص send.mjs الهدف دون إرسال. وله مهلته الخاصة."], "support/send.rs preview"),
      Q("Did the checks pass?", "هل نجحت الفحوص؟", [
        B("no", "لا", [K("The send waits", "ينتظر الإرسال", ["The reason is told in words, such as a person being at the Mac.", "يُذكر السبب بالكلمات، مثل وجود شخص عند الحاسوب."], "support/send_parse.rs parse_preview", "none", "fail")]),
        B("yes", "نعم", [K("You tap Send", "تضغط إرسال", ["The tap approves that exact text with its hash. A change after it voids it.", "الضغط يعتمد ذلك النص بعينه برمزه. وأي تغيير بعده يُبطله."], "support/send.rs approve")]),
      ]),
      K("An approval lasts two hours", "الموافقة تدوم ساعتين", ["After that the draft must be approved again.", "بعدها يجب اعتماد المسودة من جديد."], "support/view.ts APPROVAL_MS"),
    ],
  },
  {
    head: T("2. The paste", "2. اللصق"),
    steps: [
      K("It waits until the Mac is idle", "ينتظر حتى يخلو الحاسوب", ["At least 120 seconds with nobody typing, so it never collides with you.", "120 ثانية على الأقل دون كتابة، فلا يصطدم بك."], "support/send.rs run_outgoing"),
      K("It checks the header and the composer", "يفحص العنوان ومربع الكتابة", ["The open chat must be the reply group, and its composer must be empty.", "يجب أن تكون المحادثة المفتوحة مجموعة الردود، ومربع الكتابة فارغاً."], "kun#277"),
      K("It pastes and presses Enter", "يلصق ويضغط Enter", ["Into WhatsApp Desktop, as you would by hand.", "في WhatsApp Desktop، كما تفعل بيدك."], "kun#277"),
      Q("Does the sent row appear?", "هل يظهر صف المرسَل؟", [
        B("yes", "نعم", [K("The send is recorded", "يُسجَّل الإرسال", ["The chat file shows the row as ours, and the ledger gets a line.", "يُظهر ملف المحادثات الصف منا، ويأخذ السجل سطراً."], "support/send_parse.rs parse_outgoing", "none", "end")]),
        B("not sure", "غير متأكد", [K("It is marked unknown", "يُعلَّم مجهولاً", ["It is never sent twice. You clear it after looking at the chat.", "لا يُرسل مرتين. وتزيل العلامة بعد أن تنظر في المحادثة."], "support/send.rs clear_unknown")]),
      ]),
    ],
  },
  {
    head: T("3. The limits", "3. الحدود"),
    steps: [
      K("Only the reply group", "مجموعة الردود فقط", ["Chat 6 of Al-Ibda. Never a direct message, to anyone.", "المحادثة 6 في الإبداع. ولا رسائل خاصة لأحد أبداً."], "kun#277"),
      K("The parents' group is read-only", "مجموعة أولياء الأمور للقراءة فقط", ["Kun reads it for cases and never writes in it.", "يقرؤها كُن للحالات ولا يكتب فيها."], "kun#277"),
      mark(K("Auto-answer is off", "الرد الآلي متوقف", ["A guide case with a live entry, a good bench score and outside quiet hours could go without a tap. It is off.", "حالة دليل بمدخل حي ودرجة جيدة وخارج ساعات الهدوء قد تُرسل دون ضغطة. وهو متوقف."], "kun#341", "none", "end"), "planned"),
    ],
  },
]

// ---- 7. Knowledge ----
export const KNOWLEDGE_CHART: Phase[] = [
  {
    head: T("1. A solved case becomes an answer", "1. حالة محلولة تصير جواباً"),
    steps: [
      K("A case is solved", "حالة حُلّت", ["By a guide, a fix or a reply a person sent.", "بدليل أو إصلاح أو رد أرسله شخص."], "support/view.ts STAGES", "none", "start"),
      K("An entry is written", "يُكتب مدخل", ["The question as people ask it, a short answer in both languages, the steps.", "السؤال كما يسأله الناس، وجواب قصير باللغتين، والخطوات."], "support/validation.rs kb_input"),
      Q("Does it pass the scrub?", "هل يجتاز التنقية؟", [
        B("no", "لا", [K("It is blocked, not trimmed", "يُحجب ولا يُقصّ", ["A name or a number in it stops it. A person rewrites it.", "اسم أو رقم فيه يوقفه. ويعيد شخص كتابته."], "support/view.ts canRetire", "none", "fail")]),
        B("yes", "نعم", [K("It goes live by itself", "ينشر نفسه", ["Published after the scrub, with no tap. The chatbot can use it.", "ينشر بعد التنقية دون ضغطة. ويستطيع المساعد استخدامه."], "support/kb.tsx Knowledge")]),
      ]),
      K("An entry can be retired", "يمكن سحب المدخل", ["One that went stale leaves the live set at once.", "المدخل القديم يغادر المجموعة الحية فوراً."], "support/validation.rs retire_args"),
    ],
  },
  {
    head: T("2. Guides and clips", "2. الأدلة والمقاطع"),
    steps: [
      K("Every fix is also written as a guide", "كل إصلاح يُكتب دليلاً أيضاً", ["In hogwarts docs-ar and docs-en under support, then the index is rebuilt.", "في hogwarts تحت docs-ar وdocs-en في support، ثم يُعاد بناء الفهرس."], "support/actions.rs support_guides"),
      K("The Guides tab lists them", "تبويب الأدلة يعرضها", ["The slugs of the help guides, in one list.", "معرّفات أدلة المساعدة في قائمة واحدة."], "support/guides.tsx GuidesView"),
      K("A missing clip is briefed", "المقطع الناقص يُوصَف", ["A brief of six lines. The video department makes it and media-qa checks it.", "وصف من ستة أسطر. ينتجه قسم الفيديو ويفحصه media-qa."], "support/videos.tsx VideosView"),
    ],
  },
  {
    head: T("3. What is still missing", "3. ما ينقص بعد"),
    steps: [
      K("A question with no answer is a gap", "سؤال بلا جواب فجوة", ["Ranked by how often it came back.", "مرتبة بعدد مرات عودتها."], "support/gaps.tsx GapsView"),
      K("Each gap leaves by a door", "كل فجوة تخرج من باب", ["Record an answer, write a guide or film a clip.", "سجّل جواباً أو اكتب دليلاً أو صوّر مقطعاً."], "kun#341", "none", "end"),
    ],
  },
]

// ---- 8. Ledger ----
export const LEDGER_CHART: Phase[] = [
  {
    head: T("1. Write it down", "1. دوّنه"),
    steps: [
      K("Every send gets a line", "كل إرسال يأخذ سطراً", ["Who sent it, when, and to which case: a person, or the auto lane.", "من أرسله ومتى ولأي حالة: شخص أو المسار الآلي."], "support/send_parse.rs parse_meta", "none", "start"),
      K("A case is closed by someone", "الحالة يغلقها أحد", ["Ali, Ali with the agent, or Abdout. The close names the reply time.", "علي أو علي مع الوكيل أو عبدالله. ويذكر الإغلاق زمن الرد."], "support/view.ts CLOSERS"),
      K("A person marks it up or down", "شخص يقيّمها بإيجابي أو سلبي", ["One mark per case, kept in the trial record.", "تقييم واحد لكل حالة، يُحفظ في سجل التجربة."], "support/view.ts MARKS"),
    ],
  },
  {
    head: T("2. Measure", "2. قِس"),
    steps: [
      K("The scorecard", "بطاقة الأداء", ["Closed share, quality, privacy incidents and median first reply, over two weeks.", "نسبة الإغلاق والجودة وحوادث الخصوصية ووسيط أول رد، على أسبوعين."], "support/actions.rs support_scorecard"),
      K("The gate to autopilot", "بوابة الطيار الآلي", ["At least 70% closed, quality 90%, no privacy incident, first reply under 15 minutes.", "إغلاق 70% على الأقل وجودة 90% وبلا حادثة خصوصية وأول رد أقل من 15 دقيقة."], "support/trial.rs gate_checks"),
      K("The bench scores each stage", "المقياس يقيّم كل مرحلة", ["Per lane, so a stage can be pinned to the lane that earns it.", "لكل مسار، فيُثبَّت لكل مرحلة المسار الذي يستحقها."], "support/lanes.tsx Lanes", "none", "end"),
    ],
  },
]
