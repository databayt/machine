// docs/stations/doors — station 1 of the orderchain: the six doors. Chat is written from the code as it stands and has pages of its
// own; issues, jobs, WhatsApp, Slack and the terminal live in kun's scripts and get one page each.
// A code reference is "<path under src/components> <identifier>": the identifier really occurs in that file and is the thing
// that does the step (chat/content.tsx submitText). No line numbers: they go stale. An issue is "kun#269".
import type { FlowStep, Page, Track } from "../config.ts"
import { B, R, S, T } from "./helpers.ts"

// ---- the home screen ----------------------------------------------------------------------------------------

/** Tapping one of the three home options. */
const OPTION_FLOW: FlowStep[] = [
  S("start", "Empty chat: up to three options", "محادثة فارغة: حتى ثلاثة خيارات", "chat/suggestions.tsx Suggestions"),
  S("ask", "What does the row do?", "ماذا يفعل الصف؟", "chat/content.tsx pickOption", undefined, [
    B("formula", "صيغة", [
      S("step", "The station's script fills the box with no model, and the formula's route, model and effort are kept for the next send", "يملأ نص المحطة المربع بلا نموذج، ويُحفظ مسار الصيغة ونموذجها وجهدها للإرسال التالي", "chat/content.tsx fillWith"),
      S("end", "Nothing is sent: read it, then press Enter", "لا يُرسل شيء: اقرأها ثم اضغط Enter"),
    ]),
    B("quick action or repeated ask", "إجراء سريع أو طلب متكرر", [
      S("step", "Its words fill the box, then refine runs on them: the station's formula match first, else one model turn", "تملأ كلماته المربع، ثم يعمل التحسين عليها: مطابقة صيغة المحطة أولاً، وإلا دورة نموذج واحدة", "chat/content.tsx refineText"),
      S("end", "⌘Z brings back the words from before the refine", "⌘Z يعيد الكلمات التي كانت قبل التحسين"),
    ]),
    B("opens a page", "يفتح صفحة", [S("end", "The app page opens at once", "تُفتح صفحة التطبيق فوراً", "chat/content.tsx openHref")]),
    B("runs a tool", "يشغّل أداة", [S("end", "The tool runs, and its output comes back into the chat as a result with a small trace", "تعمل الأداة، ويعود ناتجها إلى المحادثة كنتيجة مع أثر صغير", "chat/content.tsx runOption")]),
    B("For you", "لك", [S("end", "An update, a link, a setting, or a department switch with a fill and the gear open", "تحديث أو رابط أو إعداد، أو تبديل قسم مع ملء وفتح الترس", "chat/content.tsx pickTurn")]),
    B("✕", "✕", [S("end", "Hidden for this visit, and logged as dismiss", "يُخفى في هذه الزيارة ويُسجَّل كرفض", "chat/suggestions.tsx Suggestions")]),
  ]),
]

const HOME_TRACK: Track[] = [
  R("The Department and Repo selects under the box; each remembers its choice", "قائمتا القسم والمستودع تحت المربع؛ وكل منهما تتذكر اختيارها", "chat/context.tsx useWorkingContext", "works"),
  R("Home options: at most three, ranked on the spot, ✕ hides one", "خيارات البداية: ثلاثة على الأكثر، تُرتَّب فوراً، و✕ يخفي واحداً", "chat/score.ts rank", "works"),
  R("Refine shows nothing while it runs and no error if it fails", "التحسين لا يُظهر شيئاً أثناء عمله ولا خطأ إن فشل", "chat/composer.tsx refineError", "gap"),
]

// ---- typing -------------------------------------------------------------------------------------------------

const TYPING_TRACK: Track[] = [
  R("The / menu lists formulas first, then the department's skills, then the rest", "قائمة / تعرض الصيغ أولاً، ثم مهارات القسم، ثم البقية", "chat/keywords.ts slashFilter", "works"),
  R("Grey text completes the line from the asks your department sends again and again", "النص الرمادي يكمل السطر من الطلبات التي يكررها قسمك", "gate/pool-pure.ts complete", "works"),
  R("Live spelling fixes a word on a boundary, and Backspace takes the fix back", "التدقيق الحي يصحّح الكلمة عند الحدّ، والرجوع يلغي التصحيح", "chat/live-pure.ts liveFix", "works"),
]

// ---- voice --------------------------------------------------------------------------------------------------

/** The voice path, from the mic to text in the box. */
const VOICE_FLOW: FlowStep[] = [
  S("start", "Tap the mic", "اضغط الميكروفون", "voice/content.tsx toggle"),
  S("ask", "Is voice ready?", "هل الصوت جاهز؟", "voice/content.tsx needsModel", undefined, [
    B("outside the app", "خارج التطبيق", [S("fail", "The mic is disabled: voice works inside the Kun app only", "الميكروفون معطّل: الصوت يعمل داخل تطبيق كن فقط")]),
    B("not built", "غير مضمَّن", [S("fail", "The mic is disabled in this build", "الميكروفون معطّل في هذه النسخة", "voice/rust.rs NotBuilt")]),
    B("no model yet", "لا نموذج بعد", [
      S("step", "The button offers the 141 MB speech model, with a percentage while it downloads", "يعرض الزر نموذج الكلام 141 MB مع نسبة التنزيل", "voice/content.tsx fetchModel"),
      S("end", "Download it, then tap the mic again", "نزّله ثم اضغط الميكروفون مرة أخرى"),
    ]),
    B("yes", "نعم", [
      S("step", "Recording starts. Every 1.5 s the last 20 s are transcribed as a grey draft at the end of the box", "يبدأ التسجيل. وكل 1.5 ثانية تُحوَّل آخر 20 ثانية إلى مسودة رمادية في آخر المربع", "voice/live.ts startLiveRecording"),
    ]),
  ]),
  S("step", "Tap again: the whole clip is sent to be transcribed once", "اضغط مرة أخرى: يُرسل التسجيل كله ليُحوَّل مرة واحدة", "voice/content.tsx toggle"),
  S("ask", "Does Rust accept the clip?", "هل تقبل Rust التسجيل؟", "voice/audio.rs prepare", undefined, [
    B("under 0.3 s", "أقل من 0.3 ث", [S("fail", "“The recording is too short”", "«التسجيل قصير جداً»")]),
    B("over 120 s", "أكثر من 120 ث", [S("fail", "“clip longer than two minutes”", "«التسجيل أطول من دقيقتين»")]),
    B("silence", "صمت", [S("fail", "“No speech was heard”", "«لم يُسمع كلام»")]),
    B("speech", "كلام", [S("step", "Resampled to 16 kHz; the hotwords lead the speech model", "يُعاد أخذ العينات إلى 16 kHz؛ وتتصدر الكلمات المفضلة نموذج الكلام", "voice/hotwords.rs hotword_list_in")]),
  ]),
  S("step", "whisper.cpp transcribes on this computer, on the small model if it is on disk, else base", "يحوّل whisper.cpp الكلام إلى نص على هذا الحاسوب، بالنموذج small إن وُجد على القرص وإلا base", "voice/rust.rs transcribe", "works"),
  S("ask", "Is there any text?", "هل يوجد نص؟", "voice/content.tsx toggle", undefined, [
    B("empty", "فارغ", [S("fail", "Nothing is added to the box, and no message says why", "لا يُضاف شيء إلى المربع، ولا تقول رسالة السبب", "voice/content.tsx toggle", "gap")]),
    B("text", "نص", [
      S("step", "Fixed without a model (the gate's dictionary, then your known names), then one Haiku cleanup of at most 10 s", "يُصحَّح بلا نموذج (قاموس البوابة ثم أسماؤك المعروفة)، ثم تنقية واحدة بـ Haiku لا تتجاوز 10 ثوانٍ", "voice/actions.ts voiceClean"),
    ]),
  ]),
  S("step", "The words are added to what is already in the box", "تُضاف الكلمات إلى ما في المربع", "chat/composer.tsx onTranscript"),
  S("end", "Not sent: you edit, then press Enter", "لا تُرسل: تعدّل ثم تضغط Enter"),
]

const VOICE_TRACK: Track[] = [
  R("Voice is transcribed on this computer, in Arabic and English", "الصوت يُحوَّل إلى نص على هذا الحاسوب، بالعربية والإنجليزية", "voice/rust.rs transcribe", "works"),
  R("The department's hotwords lead the speech model, with the repo's blocks and the sub's keywords", "كلمات القسم المفضلة تتصدر نموذج الكلام، مع بلوكات المستودع وكلمات القسم الفرعي", "voice/hotwords.rs hotword_list_in", "works"),
  R("A spoken summary when you asked by voice", "ملخص منطوق حين تسأل بالصوت", "chat/content.tsx closeGate", "works"),
  R("A dictation that fills a formula is recorded as typed, and gets no spoken reply", "الإملاء الذي يملأ صيغة يُسجَّل كمكتوب ولا ينال رداً منطوقاً", "chat/composer.tsx submit", "gap"),
  R("Read-aloud has no switch in the app", "القراءة بصوت عالٍ بلا مفتاح في التطبيق", "menu/use-read-aloud.ts useReadAloud", "gap"),
]

// ---- from Enter to the run ----------------------------------------------------------------------------------

/** From Enter to the run: the heart of the door. */
const SEND_FLOW: FlowStep[] = [
  S("start", "Enter (Shift+Enter is a new line)", "Enter (و Shift+Enter سطر جديد)", "chat/composer.tsx submit"),
  S("step", "An empty box, or a run still busy: nothing happens. Otherwise your chips become a References block, the source is voice or typed, and the box empties", "مربع فارغ أو تشغيل ما زال مشغولاً: لا شيء. وإلا تصير الشرائح كتلة مراجع، ويكون المصدر voice أو typed، ويفرغ المربع", "chat/composer.tsx submit"),
  S("ask", "What is this message?", "ما هذه الرسالة؟", "chat/content.tsx submitText", undefined, [
    B("first reply in a stage chat", "أول رد في محادثة مرحلة", [S("end", "Opens that stage's discussion; no gate", "تفتح نقاش تلك المرحلة؛ بلا بوابة", "chat/content.tsx askStage")]),
    B("first message, and it names a formula", "أولى الرسائل وتسمّي صيغة", [
      S("step", "The formula fills the box, and the department switches if your words name another", "تملأ الصيغة المربع، ويتبدّل القسم إن سمّت كلماتك قسماً آخر", "chat/content.tsx applyMatch"),
      S("end", "Nothing is sent: read it, then press Enter again", "لا يُرسل شيء: اقرأها ثم اضغط Enter مرة أخرى"),
    ]),
    B("anything else", "غير ذلك", [S("step", "Goes on to choose the gate mode", "تمضي إلى اختيار وضع البوابة", "chat/content.tsx sendRouted")]),
  ]),
  S("ask", "Which gate mode?", "أي وضع للبوابة؟", "chat/content.tsx sendRouted", undefined, [
    B("new chat, first message", "محادثة جديدة، الرسالة الأولى", [
      S("step", "A first message that starts “ask Codex to …” moves the target to that agent", "الرسالة الأولى التي تبدأ بـ «اطلب من Codex …» تنقل الهدف إلى ذلك الوكيل", "chat/target-pure.ts mentionTarget", "gap"),
      S("step", "The gate reads your words and places them: department, formula, route, loose or clear. If it throws, your own words go as typed with no ledger line", "تقرأ البوابة كلماتك وتوجّهها: القسم والصيغة والمسار، وفضفاضة أو واضحة. وإن تعطلت تذهب كلماتك كما كتبتها بلا سطر في السجل", "gate/prepare.ts runPrepare"),
      S("ask", "Did the gate leave it open, and is the target Kun?", "هل تركتها البوابة مفتوحة، وهل الهدف كن؟", "front/flow.ts frontStage", undefined, [
        B("yes", "نعم", [
          S("ask", "What does the front layer decide?", "ماذا تقرر الطبقة الأمامية؟", "front/flow.ts frontStage", undefined, [
            B("a greeting", "تحية", [S("end", "The reply shows in the chat; no agent starts and no session begins, so your next message is a first message again", "يظهر الرد في المحادثة؛ ولا يبدأ وكيل ولا جلسة، فتكون رسالتك التالية أولى من جديد", "chat/content.tsx send")]),
            B("several jobs", "عدة مهام", [S("end", "The Split into steps card takes the place of the run; close it and your words return to the box, and sent as they are they run without the front layer", "تحل بطاقة «قسّم إلى خطوات» محل التشغيل؛ أغلقها فتعود كلماتك إلى المربع، وإن أُرسلت كما هي تعمل بلا الطبقة الأمامية", "chat/content.tsx frontSkip")]),
            B("run on", "المتابعة", [S("step", "The message goes on, and the front layer may fill a department or route the gate left open", "تمضي الرسالة، وقد تملأ الطبقة الأمامية قسماً أو مساراً تركته البوابة مفتوحاً", "front/flow.ts frontStage")]),
          ]),
        ]),
        B("no", "لا", [S("step", "No call; the gate's placement stands", "بلا نداء؛ ويبقى توجيه البوابة", "front/flow.ts gateLeftOpen")]),
      ]),
      S("step", "A loose text gets a brief first, then the standard prompt is built and one ledger line is written", "النص الفضفاض يأخذ موجزاً أولاً، ثم يُبنى الطلب القياسي ويُكتب سطر واحد في السجل", "gate/prepare.ts runPrepare"),
    ]),
    B("a reply, or the box held a formula", "رد أو مربع فيه صيغة", [S("step", "Record: the text is corrected and recorded, and not routed again", "تسجيل: يُصحَّح النص ويُسجَّل، ولا يُعاد توجيهه", "gate/prepare.ts runPrepare")]),
    B("a task, a stage chat, a work order", "مهمة أو محادثة مرحلة أو أمر عمل", [S("step", "No gate and no ledger line; the text goes straight to the run", "بلا بوابة وبلا سطر في السجل؛ يذهب النص مباشرة إلى التشغيل", "chat/content.tsx sendRouted")]),
  ]),
  S("ask", "Did the gate pick another department?", "هل اختارت البوابة قسماً آخر؟", "chat/rust.rs dept_note", undefined, [
    B("yes", "نعم", [S("step", "The chat moves there; a “moved to …” note leads the answer, and later turns of the chat stay in it", "تنتقل المحادثة إليه؛ وتتصدر الإجابة ملاحظة «نُقل إلى …»، وتبقى الأدوار اللاحقة فيه", "chat/rust.rs dept_note")]),
    B("no", "لا", [S("step", "The selected department stands", "يبقى القسم المختار", "chat/rust.rs department_for")]),
  ]),
  S("ask", "Can the run start?", "هل يبدأ التشغيل؟", "chat/rust.rs ask", undefined, [
    B("private work, not on Claude with your own sign-in", "عمل خاص ولا على Claude بدخولك", [S("fail", "Refused before anything starts", "يُرفض قبل أن يبدأ أي شيء", "chat/rust.rs private_allowed")]),
    B("Claude unavailable", "Claude غير متاح", [S("step", "Settings → Fallback decides; private work never moves to a free route", "تقرر الإعدادات ← الرجوع؛ والعمل الخاص لا ينتقل إلى مسار مجاني", "chat/rust.rs should_fall_back")]),
    B("yes", "نعم", [S("step", "The run starts on your target; Claude Code with a repo chosen starts in that repo's own clone when the profile may write code", "يبدأ التشغيل على هدفك؛ وClaude Code مع مستودع مختار يبدأ في نسخة ذلك المستودع إن سمح الملف الشخصي بكتابة الكود", "chat/rust.rs code_cwd")]),
  ]),
  S("end", "The answer streams into the chat", "تتدفق الإجابة في المحادثة"),
]

const SEND_TRACK: Track[] = [
  R("A first message gets the full gate; a reply or a filled formula is recorded", "الرسالة الأولى تنال البوابة كاملة؛ والرد أو الصيغة المملوءة تُسجَّل", "chat/content.tsx sendRouted", "works"),
  R("A first message that names a formula fills the box instead of sending", "الرسالة الأولى التي تسمّي صيغة تملأ المربع بدل الإرسال", "chat/content.tsx submitText", "works"),
  R("Stop while the gate prepares does not cancel refine: it can take up to 240 s to stop", "الإيقاف أثناء تحضير البوابة لا يلغي التحسين: قد يستغرق حتى 240 ث", "chat/rust.rs REFINE_SECS", "gap"),
  R("“Ask Codex to …” changes the saved target for later chats too", "«اطلب من Codex …» يغيّر الهدف المحفوظ للمحادثات اللاحقة أيضاً", "chat/target-pure.ts writeTarget", "gap"),
  R("No offline message: an offline send fails as a run error", "لا رسالة لانقطاع الشبكة: الإرسال دون اتصال يفشل كخطأ تشغيل", "chat/content.tsx onEvent", "gap"),
]

// ---- after the run starts -----------------------------------------------------------------------------------

/** What can happen after the run starts. */
const AFTER_FLOW: FlowStep[] = [
  S("start", "The run is streaming", "التشغيل يتدفق", "chat/content.tsx onEvent"),
  S("ask", "How does it end?", "كيف ينتهي؟", "chat/content.tsx onEvent", undefined, [
    B("you press stop", "تضغط إيقاف", [
      S("end", "The run stops and the ledger records fail. If the gate is still preparing, the send never starts, but a refine already running keeps going", "يتوقف التشغيل ويسجّل السجل fail. وإن كانت البوابة ما زالت تحضّر فلا يبدأ الإرسال، لكن التحسين الجاري يواصل عمله", "chat/content.tsx stopJob"),
    ]),
    B("error", "خطأ", [S("end", "The error and a Retry button on the last answer", "الخطأ وزر إعادة المحاولة على آخر إجابة", "chat/content.tsx retry")]),
    B("a plan", "خطة", [S("end", "Accept sends the go-ahead on the working route, in the same session", "الاعتماد يرسل الإذن على مسار العمل، في الجلسة نفسها", "chat/accept.ts showAccept")]),
    B("questions", "أسئلة", [S("end", "The wizard replaces the box; your answers go back into the same session", "يحل المعالج محل المربع؛ وتعود إجاباتك إلى الجلسة نفسها", "chat/content.tsx answerWizard")]),
    B("an answer", "إجابة", [
      S("step", "Voice in, so a short summary is spoken (OS voice, at most 300 characters)", "دخلت بالصوت، فيُقرأ ملخص قصير (صوت النظام، حتى 300 حرف)", "chat/content.tsx closeGate"),
      S("end", "A Split into steps link may show under the latest answer", "قد يظهر رابط «قسّم إلى خطوات» تحت آخر إجابة", "gabriel/pure.ts planWorthy"),
    ]),
  ]),
]

const AFTER_TRACK: Track[] = [
  R("Accept sends the go-ahead on the working route in the same session", "الاعتماد يرسل الإذن على مسار العمل في الجلسة نفسها", "chat/accept.ts acceptMessage", "works"),
  R("Retry runs the full gate again only on a first message with no session", "إعادة المحاولة تُعيد البوابة كاملة فقط للرسالة الأولى بلا جلسة", "chat/content.tsx retry", "works"),
]

// ---- the pages ----------------------------------------------------------------------------------------------

const DOORS_PAGE: Page = {
  id: "order-doors",
  parent: "order",
  title: T("Doors", "الأبواب"),
  lead: T("A door is where a request enters the company. There are six, and each one ends in work that leaves a record.", "الباب هو المكان الذي يدخل منه الطلب إلى الشركة. وهي ستة أبواب، ينتهي كل منها بعمل يترك أثراً."),
  blocks: [
    {
      head: T("The six doors", "الأبواب الستة"),
      items: [
        T("Chat: the box on the home screen.", "المحادثة: المربع في الشاشة الرئيسية."),
        T("Issues: a GitHub issue the owner says yes to.", "القضايا: قضية على GitHub يوافق عليها المالك."),
        T("Jobs: work that starts by the clock.", "المهام: عمل يبدأ في موعده."),
        T("WhatsApp: fixed commands from the owner's phone.", "WhatsApp: أوامر ثابتة من هاتف المالك."),
        T("Slack: a message that becomes a run, answered in its thread.", "Slack: رسالة تصبح تشغيلاً، ويأتي الرد في سلسلتها."),
        T("Terminal: Claude Code, where most requests start.", "الطرفية: Claude Code، ومنها يبدأ معظم الطلبات."),
      ],
    },
    {
      head: T("Through the gate", "عبر البوابة"),
      lines: [T("Only the chat passes through the gate today. The terminal, Slack, WhatsApp and issues are planned to follow.", "المحادثة وحدها تمرّ عبر البوابة اليوم. ومن المخطط أن تتبعها الطرفية وSlack وWhatsApp والقضايا.")],
      track: [R("Terminal, Slack, WhatsApp and issue requests get a department from the gate", "طلبات الطرفية وSlack وWhatsApp والقضايا تنال قسماً من البوابة", "kun#269", "planned")],
    },
  ],
}

const CHAT_PAGE: Page = {
  id: "order-doors-chat",
  parent: "order-doors",
  title: T("Chat", "المحادثة"),
  lead: T(
    "The box on the home screen. It is the only door that passes through the gate today.",
    "المربع في الشاشة الرئيسية. وهو الباب الوحيد الذي يمرّ عبر البوابة اليوم.",
  ),
  blocks: [
    {
      head: T("What it does", "ما يفعله"),
      lines: [
        T(
          "The chat door takes what you type and what you say into one box. It helps while you type, hands your words to the gate, and shows the run that follows.",
          "يأخذ باب المحادثة ما تكتبه وما تقوله في مربع واحد. ويساعدك أثناء الكتابة، ويسلّم كلماتك إلى البوابة، ويعرض التشغيل الذي يليها.",
        ),
      ],
    },
    {
      head: T("What comes in", "ما يدخل"),
      items: [
        T("Words you type, or dictate with the mic. A dictation only fills the box.", "كلمات تكتبها أو تمليها بالميكروفون. والإملاء يملأ المربع فقط."),
        T("Files, links and repos you attach, and the department, repo, sub-department and block you chose.", "ملفات وروابط ومستودعات تُرفقها، والقسم والمستودع والقسم الفرعي والبلوك الذي اخترته."),
        T("A tap on an option, a chip or a menu row. Most fill the box, and an option may open a page or run a tool. None sends a message.", "لمسة على خيار أو شريحة أو صف في القائمة. معظمها يملأ المربع، وقد يفتح الخيار صفحة أو يشغّل أداة. ولا يرسل أي منها رسالة."),
      ],
    },
    {
      head: T("What goes out", "ما يخرج"),
      items: [
        T("One message to the gate: your words, a References block after them, and a source, typed or voice.", "رسالة واحدة إلى البوابة: كلماتك وبعدها كتلة مراجع، ومصدر هو typed أو voice."),
        T("A run on the target you picked in Settings, and its answer streaming back into the chat.", "تشغيل على الهدف الذي اخترته في الإعدادات، وإجابته تتدفق عائدة إلى المحادثة."),
        T("Two lines in the ledger: one before the run, one when it ends.", "سطران في السجل: واحد قبل التشغيل وواحد عند انتهائه."),
      ],
    },
    {
      head: T("Status and open items", "الحال والمفتوح"),
      lines: [
        T(
          "The chat door works as the pages below describe. The gaps are marked on the page they belong to.",
          "يعمل باب المحادثة كما تصفه الصفحات أدناه. وتُعلَّم الثغرات في الصفحة التي تخصها.",
        ),
      ],
    },
  ],
}

const HOME_PAGE: Page = {
  id: "order-doors-home",
  parent: "order-doors-chat",
  title: T("The home screen", "الشاشة الرئيسية"),
  lead: T(
    "The home screen is the chat before the first message: a greeting, the box, two selects, up to three options and a gear.",
    "الشاشة الرئيسية هي المحادثة قبل الرسالة الأولى: تحية والمربع وقائمتان وحتى ثلاثة خيارات وترس.",
  ),
  blocks: [
    {
      head: T("What you see", "ما تراه"),
      items: [
        T("Greeting: one fixed line, “A great journey is about to begin”. In a chat you reopened, a line under it says Continuing and the chat's title.", "التحية: سطر ثابت واحد، «رحلة عظيمة على وشك أن تبدأ». وفي محادثة أعدت فتحها يقول سطر تحته «تتابع» ويذكر عنوانها."),
        T("The box: + on one side to attach, the mic, and one round button. The button is the send arrow once there is text, the stop square while a run is busy, and the gear while the box is empty and the department has a panel.", "المربع: + في جانب للإرفاق، والميكروفون، وزر دائري واحد. الزر سهم إرسال حين يوجد نص، ومربع إيقاف أثناء التشغيل، وترس حين يكون المربع فارغاً وللقسم لوحة."),
        T("Under the box: the Department and Repo selects. Under them: up to three options.", "تحت المربع: قائمتا القسم والمستودع. وتحتهما: حتى ثلاثة خيارات."),
        T("For a team lead, request cards from teammates (Approve, Decline) sit above the options.", "لقائد الفريق، تظهر فوق الخيارات بطاقات طلبات الزملاء (قبول، رفض)."),
      ],
    },
    {
      head: T("The selects", "القوائم"),
      items: [
        T("Department: the ones your profile allows. It is saved in Settings when you change it, so the menu and the sidebar follow.", "القسم: ما يسمح به ملفك. يُحفظ في الإعدادات حين تغيّره، فتتبعه القائمة والشريط الجانبي."),
        T("Repo: eight databayt repos (hogwarts, mkan, codebase, kun, machine, marketing, crm, catalog), filtered by your profile, hogwarts first and the default. The choice is remembered per department, and a repo not on this computer is cloned when you pick it.", "المستودع: ثمانية مستودعات لـ databayt (hogwarts وmkan وcodebase وkun وmachine وmarketing وcrm وcatalog) تُرشَّح بحسب ملفك، وhogwarts أولاً وهو الافتراضي. ويُتذكر الاختيار لكل قسم، والمستودع غير الموجود على الحاسوب يُستنسخ حين تختاره."),
        T("Sub-department and block are not here: they lead the gear's first row, before the tabs. A sub shows only when the department has subs. Every department names a default sub (Deals in Sales, Web in Tech) that opens first, so there is no “All of …” row. It is remembered per department.", "القسم الفرعي والبلوك ليسا هنا: هما في أول صف الترس قبل التبويبات. والقسم الفرعي يظهر فقط إن كان للقسم أقسام فرعية. ولكل قسم قسم فرعي افتراضي (الصفقات في المبيعات، والويب في التقنية) يُفتح أولاً، فلا صف «كل …». ويُتذكر لكل قسم."),
        T("A block shows only when the repo has blocks, “All” by default, remembered per repo. With none chosen, a block your words name is used. A tab may show only for some subs, repos or blocks (Sales: Funnel and Waves for Leads and Deals, Pitch once a block is picked).", "والبلوك يظهر فقط إن كان للمستودع بلوكات، و«الكل» افتراضياً، ويُتذكر لكل مستودع. وبلا اختيار يُستعمل البلوك الذي تسمّيه كلماتك. وقد يظهر تبويب لبعض الأقسام الفرعية أو المستودعات أو البلوكات فقط (المبيعات: القمع والموجات للعملاء المحتملين والصفقات، والعرض متى اختيرت كتلة)."),
        T("Who answers (Kun, a code agent, a chat model) is set in Settings, not on this screen.", "من يجيب (كن أو وكيل برمجة أو نموذج محادثة) يُضبط في الإعدادات، لا في هذه الشاشة."),
      ],
    },
    {
      head: T("The gear", "الترس"),
      lines: [
        T(
          "The gear opens a panel above the box. Its tabs and choices come from the department's settings in kun: the support desk, a CRM record field, or the Sales and Social views. Video shows its film strip as the whole panel.",
          "يفتح الترس لوحة فوق المربع. وتأتي تبويباتها وخياراتها من إعدادات القسم في kun: مكتب الدعم، أو خانة سجل العميل، أو عروض المبيعات والتواصل. والفيديو يعرض شريط أفلامه لوحةً كاملة.",
        ),
        T(
          "The panel's choices compose a request. Tab puts it in the box to edit; the round button sends it at once, with no gate, as one line carrying its sentence.",
          "تؤلّف خيارات اللوحة طلباً. Tab يضعه في المربع لتعدّله؛ والزر الدائري يرسله فوراً، بلا بوابة، في سطر واحد يحمل جملته.",
        ),
      ],
    },
    {
      head: T("The options", "الخيارات"),
      lines: [
        T(
          "The station sends every action the department could offer. The chat re-ranks them on each change (department, repo, sub, block, issue, target, gear picks, words typed), with no new call, and shows the best three.",
          "ترسل المحطة كل إجراء يمكن للقسم أن يعرضه. وتعيد المحادثة ترتيبها عند كل تغيير (القسم والمستودع والقسم الفرعي والبلوك والقضية والهدف واختيارات الترس والكلمات المكتوبة)، بلا نداء جديد، وتعرض أفضل ثلاثة.",
        ),
        T(
          "At most one row is For you, and at most two come from one family. The five prompts you send again and again join as candidates. A row you hid is held back for 7 days, and a row shown three times and never tapped is held back too.",
          "صف واحد على الأكثر من «لك»، واثنان على الأكثر من عائلة واحدة. وتنضم إلى المرشحين الطلبات الخمسة التي ترسلها مراراً. والصف الذي أخفيته يُؤخَّر 7 أيام، والصف الذي ظهر ثلاث مرات ولم يُلمس يُؤخَّر أيضاً.",
        ),
        T(
          "A tap never sends. On a kun without the full list, the older path fills the rows: For you, then the board, then your repeated asks.",
          "اللمس لا يرسل أبداً. وعلى kun بلا القائمة الكاملة يملأ المسار الأقدم الصفوف: «لك» ثم اللوحة ثم طلباتك المتكررة.",
        ),
      ],
      flow: OPTION_FLOW,
    },
    {
      head: T("Tracking", "التتبّع"),
      lines: [T("Each behaviour of the home screen, the code that does it, and whether it works today.", "كل سلوك للشاشة الرئيسية، والكود الذي ينفّذه، وهل يعمل اليوم.")],
      track: HOME_TRACK,
    },
  ],
}

const TYPING_PAGE: Page = {
  id: "order-doors-typing",
  parent: "order-doors-chat",
  title: T("Typing", "الكتابة"),
  lead: T(
    "You type in one box. While you type it can finish a sentence, suggest a formula and fix a spelling, but none of that sends anything.",
    "تكتب في مربع واحد. وأثناء الكتابة قد يكمل جملة ويقترح صيغة ويصحّح إملاءً، لكن لا شيء من ذلك يرسل أي شيء.",
  ),
  blocks: [
    {
      head: T("Keys", "المفاتيح"),
      items: [
        T("Enter sends; Shift+Enter is a new line. The box takes up to 4,000 characters and follows the direction of what you write.", "Enter يرسل؛ وShift+Enter سطر جديد. يقبل المربع حتى 4,000 حرف ويتبع اتجاه ما تكتب."),
        T("While an input method is composing (Arabic, for one), every key belongs to it.", "أثناء تركيب لوحة إدخال (كالعربية مثلاً) تكون كل المفاتيح لها."),
        T("⌘Z brings back your text from before a chip, a / pick, a + action or a refine. It does nothing after you tap an option or after a first message fills a formula.", "⌘Z يعيد نصك الذي كان قبل شريحة أو اختيار من / أو إجراء من + أو تحسين. ولا يفعل شيئاً بعد لمس خيار أو بعد أن تملأ الرسالة الأولى صيغة."),
      ],
    },
    {
      head: T("While you type", "أثناء الكتابة"),
      items: [
        T("The / menu: it opens when / starts the text or follows a space. Formulas come first, then the department's skills, then the rest. The arrows move, Enter or Tab picks, Esc closes. A formula fills the box; a skill inserts /name.", "قائمة /: تُفتح حين تبدأ / النص أو تتبع مسافة. تأتي الصيغ أولاً، ثم مهارات القسم، ثم البقية. الأسهم تتحرك، وEnter أو Tab يختار، وEsc يغلق. الصيغة تملأ المربع؛ والمهارة تُدرج /name."),
        T("Grey text: 150 ms after the last key, with the caret at the end, the gate's pool finishes the line from asks your department sent before. Failing that, it finishes a half-typed skill, repo or block name. Tab takes it.", "النص الرمادي: بعد 150 ملّي ثانية من آخر ضغطة والمؤشر في النهاية، يكمل مخزون البوابة السطر من طلبات أرسلها قسمك من قبل. وإن لم يجد أكمل اسم مهارة أو مستودع أو بلوك مكتوباً نصفه. Tab يأخذه."),
        T("Chip: 250 ms after the last key, once the text has three words, the station looks for a formula (confidence 0.6 or more), else a skill your words name. Tab fills a formula chip or adds the skill; Esc drops it. A route is never drawn.", "الشريحة: بعد 250 ملّي ثانية من آخر ضغطة، متى بلغ النص ثلاث كلمات، تبحث المحطة عن صيغة (ثقة 0.6 فأكثر)، وإلا عن مهارة تسمّيها كلماتك. Tab يملأ شريحة الصيغة أو يضيف المهارة؛ وEsc يتركها. ولا يُرسم مسار أبداً."),
        T("Underlines: the skills, repos, blocks, subs and departments your words name. A repo or block other than the focused one offers a one-tap “Focus on …”, never a silent switch.", "التسطير: المهارات والمستودعات والبلوكات والأقسام الفرعية والأقسام التي تسمّيها كلماتك. والمستودع أو البلوك غير المركَّز عليه يعرض «التركيز على …» بلمسة، ولا تبديل صامتاً أبداً."),
        T("Options for a missing detail: on a first message the box may say in grey what the request still lacks and offer up to three options. The Intent page of The gate has the detail.", "خيارات لتفصيل ناقص: في الرسالة الأولى قد يقول المربع بالرمادي ما ينقص الطلب ويعرض حتى ثلاثة خيارات. وصفحة «القصد» من البوابة فيها التفصيل."),
      ],
    },
    {
      head: T("Live spelling", "التدقيق الحي"),
      items: [
        T("When you type a space or punctuation, the word you finished is checked against the gate's learned dictionary and fixed on the spot, flashing for 300 ms.", "حين تكتب مسافة أو علامة ترقيم، تُفحص الكلمة التي أنهيتها على قاموس البوابة المتعلَّم وتُصحَّح في مكانها، وتومض 300 ملّي ثانية."),
        T("A known name is never changed: your skills, agents, repos, blocks, departments, subs and your own name.", "الاسم المعروف لا يتغير أبداً: مهاراتك ووكلاؤك ومستودعاتك وبلوكاتك وأقسامك وأقسامك الفرعية واسمك."),
        T("Backspace right after a fix puts the original word back, and that pair is not offered again. A paste and a word in the middle of a composition are left alone.", "الرجوع بعد التصحيح مباشرة يعيد الكلمة الأصلية، ولا يُعرض هذا الزوج ثانية. واللصق والكلمة في وسط التركيب يُتركان."),
      ],
    },
    {
      head: T("Files and references", "الملفات والمراجع"),
      items: [
        T("The + menu: Images, Videos, Audio, Documents, Link and, in the app, a WhatsApp chat. Kun can add rows too: formula actions, and shortcuts to a gear tab.", "قائمة +: صور وفيديو وصوت ومستندات ورابط، وفي التطبيق محادثة WhatsApp. ويستطيع kun إضافة صفوف أخرى: إجراءات صيغ، واختصارات إلى تبويب في الترس."),
        T("Repos you picked on the Repos tab ride every message until you unpick them. Each file, link and repo shows as a chip above the text, with an ✕.", "المستودعات التي اخترتها في تبويب المستودعات ترافق كل رسالة حتى تلغي اختيارها. وكل ملف ورابط ومستودع يظهر شريحة فوق النص ومعه ✕."),
        T("They go with the message as a References block after your words. The gate scores only your words, never the block.", "وتذهب مع الرسالة ككتلة مراجع بعد كلماتك. والبوابة تقيّم كلماتك فقط، لا الكتلة."),
        T("A video you attach becomes the film's source: a formula with a source slot takes it, and an untouched filled formula is filled again with it.", "الفيديو الذي ترفقه يصير مصدر الفيلم: الصيغة ذات خانة المصدر تأخذه، والصيغة المملوءة التي لم تلمسها تُملأ ثانية به."),
      ],
    },
    {
      head: T("Tracking", "التتبّع"),
      lines: [T("Each behaviour of the box, the code that does it, and whether it works today.", "كل سلوك للمربع، والكود الذي ينفّذه، وهل يعمل اليوم.")],
      track: TYPING_TRACK,
    },
  ],
}

const VOICE_PAGE: Page = {
  id: "order-doors-voice",
  parent: "order-doors-chat",
  title: T("Voice", "الصوت"),
  lead: T(
    "Tap the mic, speak, tap again. The words land in the box, and nothing is sent until you press Enter.",
    "اضغط الميكروفون وتكلّم ثم اضغط مرة أخرى. تقع الكلمات في المربع، ولا يُرسل شيء حتى تضغط Enter.",
  ),
  blocks: [
    {
      head: T("From the mic to the box", "من الميكروفون إلى المربع"),
      lines: [
        T(
          "It is tap to start and tap to stop; there is no hold. The audio stays on this computer.",
          "اضغط للبدء واضغط للإيقاف؛ ولا يوجد ضغط مطوّل. ويبقى الصوت على هذا الحاسوب.",
        ),
      ],
      flow: VOICE_FLOW,
    },
    {
      head: T("Speech and language", "الكلام واللغة"),
      items: [
        T("The speech model is whisper.cpp. The base model (141 MB) is the default; the small one is used for the final pass once it is on disk.", "نموذج الكلام هو whisper.cpp. والنموذج base (141 MB) هو الافتراضي؛ ويُستعمل small في المرور النهائي متى وُجد على القرص."),
        T("The grey drafts always use base, in the page's language. The final pass detects Arabic or English; it uses the page's language only when whisper picks something else.", "المسودات الرمادية تستعمل base دائماً، بلغة الصفحة. والمرور النهائي يكتشف العربية أو الإنجليزية؛ ولا يستعمل لغة الصفحة إلا إن اختار whisper لغة أخرى."),
        T("Hotwords lead the model, at most 60: the block, the repo's other blocks, the sub's keywords, the department's phrases, then the gate's vocabulary.", "الكلمات المفضلة تتصدر النموذج، 60 كحد أقصى: البلوك، وبلوكات المستودع الأخرى، وكلمات القسم الفرعي، وعبارات القسم، ثم مفردات البوابة."),
        T("A setting can send a long clip to a GPU machine in the compute pool. It is off by default, and any failure falls back to whisper.", "يمكن لإعداد أن يرسل تسجيلاً طويلاً إلى جهاز GPU في مجموعة الحوسبة. وهو موقوف افتراضياً، وأي فشل يعود إلى whisper."),
      ],
    },
    {
      head: T("What happens to the text", "ما يحدث للنص"),
      items: [
        T("The words are fixed with the gate's dictionary and your known names, with no model. Then one Haiku turn, 10 s at most, corrects only recognition errors. It is skipped for a private department, a free route, an empty or over-long text, and it never rewrites.", "تُصحَّح الكلمات بقاموس البوابة وأسمائك المعروفة، بلا نموذج. ثم تصحّح دورة Haiku واحدة، 10 ثوانٍ كحد أقصى، أخطاء التعرّف فقط. وتُتخطى لقسم خاص أو مسار مجاني أو نص فارغ أو أطول من اللازم، ولا تعيد الصياغة أبداً."),
        T("The result is added after what is in the box. Your message counts as voice while the last dictation is still in the text, even with typing around it.", "تُضاف النتيجة بعد ما في المربع. وتُعدّ رسالتك صوتاً ما دام آخر إملاء في النص، حتى مع كتابة حوله."),
        T("Words you change before sending are recorded as heard and sent, for the gate to learn from. Only a short edit counts: a new sentence does not.", "الكلمات التي تغيّرها قبل الإرسال تُسجَّل مسموعةً ومرسلةً لتتعلم منها البوابة. ويُحتسب التعديل القصير فقط: الجملة الجديدة لا تُحتسب."),
      ],
    },
    {
      head: T("Spoken replies", "الردود المنطوقة"),
      items: [
        T("Voice in, a short summary out: when the run did not fail, the first two sentences, at most 300 characters, are read by your computer's own voice. Code, links and markdown are dropped.", "دخلت بالصوت يخرج ملخص قصير: حين لا يفشل التشغيل تُقرأ أول جملتين، حتى 300 حرف، بصوت حاسوبك نفسه. وتُحذف الأكواد والروابط والتنسيق."),
        T("With read-aloud on, every successful reply is read in full instead (the voice stops at 2,000 characters), and so is a front-layer answer.", "ومع تشغيل القراءة بصوت عالٍ يُقرأ كل رد ناجح كاملاً بدل ذلك (يتوقف الصوت عند 2,000 حرف)، وكذلك رد الطبقة الأمامية."),
      ],
    },
    {
      head: T("Tracking", "التتبّع"),
      lines: [T("Each behaviour of the voice path, the code that does it, and whether it works today.", "كل سلوك لمسار الصوت، والكود الذي ينفّذه، وهل يعمل اليوم.")],
      track: VOICE_TRACK,
    },
  ],
}

const SEND_PAGE: Page = {
  id: "order-doors-send",
  parent: "order-doors-chat",
  title: T("From Enter to the run", "من Enter إلى التشغيل"),
  lead: T(
    "Enter starts a chain of choices: what the message is, which gate mode it gets, and whether the run can start.",
    "يبدأ Enter سلسلة اختيارات: ما الرسالة، وأي وضع للبوابة تنال، وهل يبدأ التشغيل.",
  ),
  blocks: [
    {
      head: T("The path", "المسار"),
      flow: SEND_FLOW,
    },
    {
      head: T("A first message that names a formula", "رسالة أولى تسمّي صيغة"),
      lines: [
        T(
          "In a chat with no messages yet, the station's switch reads your words. If it names a formula with confidence 0.6 or more, Enter fills the box with that formula instead of sending.",
          "في محادثة لا رسائل فيها بعد، يقرأ مفتاح المحطة كلماتك. فإن سمّى صيغة بثقة 0.6 فأكثر، يملأ Enter المربع بتلك الصيغة بدل الإرسال.",
        ),
        T(
          "The department switches if your words name another one, the formula's route, model and effort are kept for the send, and the pick is logged. Your next Enter sends the filled text in record mode.",
          "ويتبدّل القسم إن سمّت كلماتك قسماً آخر، ويُحفظ مسار الصيغة ونموذجها وجهدها للإرسال، ويُسجَّل الاختيار. وEnter التالي يرسل النص المملوء بوضع التسجيل.",
        ),
        T(
          "It does not happen once the chat has any message, or a formula is already in the box. If the fill fails, the message is sent as it is.",
          "ولا يحدث ذلك متى صار في المحادثة أي رسالة، أو كانت في المربع صيغة أصلاً. وإن فشل الملء تُرسل الرسالة كما هي.",
        ),
      ],
    },
    {
      head: T("The gate modes", "أوضاع البوابة"),
      items: [
        T("Full: the first message of a chat. It also applies after the front layer answered or opened the split card, because no agent ran.", "كاملة: الرسالة الأولى في المحادثة. وتنطبق أيضاً بعد أن أجابت الطبقة الأمامية أو فتحت بطاقة التقسيم، لأن وكيلاً لم يعمل."),
        T("Record: a reply in a running chat, or a send after a formula filled the box. The text is corrected and recorded, not routed again.", "تسجيل: رد في محادثة جارية، أو إرسال بعد أن ملأت صيغة المربع. يُصحَّح النص ويُسجَّل ولا يُعاد توجيهه."),
        T("None: a task's chat, a stage chat, a filled work order, a request composed in the gear, Accept, the wizard's answers, and a Retry of a later turn.", "بلا بوابة: محادثة مهمة، ومحادثة مرحلة، وأمر عمل مملوء، وطلب مؤلَّف في الترس، والاعتماد، وإجابات المعالج، وإعادة محاولة لدور لاحق."),
        T("Source: voice when your last dictation is still in the text, else typed. It is written on the ledger line.", "المصدر: voice إن بقي آخر إملاء في النص، وإلا typed. ويُكتب في سطر السجل."),
      ],
    },
    {
      head: T("Handing the work to another agent", "إسناد العمل إلى وكيل آخر"),
      lines: [
        T(
          "A first message that starts “ask Codex to …” (or another installed agent or seat, in English or Arabic) moves the target to that agent. The target is saved, so later chats go there too.",
          "الرسالة الأولى التي تبدأ بـ «اطلب من Codex …» (أو وكيل أو مقعد آخر مثبّت، بالإنجليزية أو العربية) تنقل الهدف إلى ذلك الوكيل. ويُحفظ الهدف، فتذهب المحادثات اللاحقة إليه أيضاً.",
        ),
        T(
          "The gate still runs. The front layer reads only a message that goes to Kun's own run, so a message that hands the work to an agent skips it. Agents not loaded yet mean no mention, never a wait.",
          "وتعمل البوابة كالمعتاد. والطبقة الأمامية لا تقرأ إلا رسالة تذهب إلى تشغيل كن نفسه، فالرسالة التي تسند العمل إلى وكيل تتخطاها. والوكلاء غير المحمّلين بعد يعني لا إسناد، ولا انتظار أبداً.",
        ),
      ],
    },
    {
      head: T("Tracking", "التتبّع"),
      lines: [T("Each behaviour of the send, the code that does it, and whether it works today.", "كل سلوك للإرسال، والكود الذي ينفّذه، وهل يعمل اليوم.")],
      track: SEND_TRACK,
    },
  ],
}

const AFTER_PAGE: Page = {
  id: "order-doors-after",
  parent: "order-doors-chat",
  title: T("After the run starts", "بعد أن يبدأ التشغيل"),
  lead: T(
    "A run streams its answer into the chat and then ends in one of five ways. Each one leaves its own control under the answer.",
    "يبث التشغيل إجابته في المحادثة ثم ينتهي بإحدى خمس طرق. وتترك كل واحدة أداتها تحت الإجابة.",
  ),
  blocks: [
    {
      head: T("How a run ends", "كيف ينتهي التشغيل"),
      flow: AFTER_FLOW,
    },
    {
      head: T("Retry", "إعادة المحاولة"),
      lines: [
        T(
          "Retry shows on the last answer when it ended in an error. It sends the same words again in place of the failed answer.",
          "تظهر إعادة المحاولة على آخر إجابة حين تنتهي بخطأ. وترسل الكلمات نفسها ثانية بدل الإجابة الفاشلة.",
        ),
        T(
          "It runs the full gate again only when all of these hold: no session is set yet, every message before it is a front-layer turn (so a first message has none before it), it is not a wizard answer, a declined wizard or a composed request, and the chat is neither a task's nor a stage's.",
          "وتعيد البوابة كاملة فقط حين تتحقق كل هذه الشروط: لم تُعيَّن جلسة بعد، وكل رسالة قبلها دور للطبقة الأمامية (فالرسالة الأولى لا شيء قبلها)، وليست إجابة معالج ولا معالجاً مرفوضاً ولا طلباً مؤلَّفاً، والمحادثة ليست لمهمة ولا لمرحلة.",
        ),
      ],
      items: [
        T("A session is set as soon as the agent reports its session id. An error before that, such as a refused run, leaves it empty.", "تُعيَّن الجلسة حين يبلّغ الوكيل بمعرّف جلسته. والخطأ قبل ذلك، كتشغيل مرفوض، يتركها فارغة."),
        T("The gate then runs as a typed message even if you spoke it, and it does not check whether a formula filled the box.", "وتعمل البوابة حينها كأنها رسالة مكتوبة حتى لو نطقتها، ولا تفحص هل ملأت صيغة المربع."),
        T("Otherwise the same words go into the existing session with no gate and no new ledger line.", "وإلا ذهبت الكلمات نفسها إلى الجلسة القائمة بلا بوابة وبلا سطر جديد في السجل."),
      ],
    },
    {
      head: T("Under the latest answer", "تحت آخر إجابة"),
      items: [
        T("A folded line says how the run went: what the gate understood, the route and model, the tools in order, and any fallback.", "سطر مطوي يقول كيف جرى التشغيل: ما فهمته البوابة، والمسار والنموذج، والأدوات بالترتيب، وأي رجوع."),
        T("Accept shows on a plan that is finished, with a working route available. It first saves the plan and the gear's picks to a file. The message then depends on the formula: a film plan creates the production and its issue, a work order creates an issue, and anything else starts at the plan's first step.", "يظهر «اعتمد الخطة» على خطة منتهية مع وجود مسار عمل. ويحفظ أولاً الخطة واختيارات الترس في ملف. ثم تتبع الرسالة الصيغة: خطة فيلم تنشئ الإنتاج وقضيته، وأمر عمل ينشئ قضية، وغير ذلك يبدأ من أول خطوة في الخطة."),
        T("When the accepted plan should have filed an issue, the chat checks GitHub and shows its link, or “not filed yet” with Check again and Ask again.", "وحين كان على الخطة المعتمدة أن تفتح قضية، تفحص المحادثة GitHub وتعرض رابطها، أو «لم تُفتح بعد» مع زرّي افحص ثانية واسأل ثانية."),
        T("The wizard asks the run's questions one card at a time. Submit sends the answers; Cancel or Esc tells the run to go on with sensible defaults; Chat about this lets you answer in your own words.", "يعرض المعالج أسئلة التشغيل بطاقة بطاقة. «إرسال» يرسل الإجابات؛ و«إلغاء» أو Esc يخبر التشغيل أن يمضي بافتراضات معقولة؛ و«تحدث عن هذا» يتيح لك أن تجيب بكلماتك."),
        T("Continue in … carries the chat into a code agent's terminal. A private department's chat is offered Claude Code only.", "«تابع في …» ينقل المحادثة إلى طرفية وكيل برمجة. ومحادثة القسم الخاص لا تُعرض عليها إلا Claude Code."),
        T("Split into steps shows when the first message addressed two or more departments or handed parts to several people, and the department is not private. The Gabriel page says what it does.", "«قسّم إلى خطوات» يظهر حين خاطبت الرسالة الأولى قسمين أو أكثر أو أسندت أجزاء إلى عدة أشخاص، ولم يكن القسم خاصاً. وصفحة جبريل تقول ما يفعله."),
        T("A chat you reopen keeps its department, sub-department and block for its later turns.", "والمحادثة التي تعيد فتحها تحتفظ بقسمها وقسمها الفرعي وبلوكها في أدوارها اللاحقة."),
      ],
    },
    {
      head: T("Tracking", "التتبّع"),
      lines: [T("Each behaviour after the run starts, the code that does it, and whether it works today.", "كل سلوك بعد أن يبدأ التشغيل، والكود الذي ينفّذه، وهل يعمل اليوم.")],
      track: AFTER_TRACK,
    },
  ],
}

// ---- the other five doors: they live in kun's scripts, so they cite no code of this repo ----------------------

const ISSUES_PAGE: Page = {
  id: "order-doors-issues",
  parent: "order-doors",
  title: T("Issues", "القضايا"),
  lead: T("A teammate writes the request as a GitHub issue. Nothing runs until the owner says yes on it.", "يكتب الزميل الطلب في قضية على GitHub. ولا يعمل شيء حتى يوافق المالك عليها."),
  blocks: [
    {
      head: T("From an issue to a run", "من القضية إلى التشغيل"),
      flow: [
        S("start", "An open issue in kun with the queue label", "قضية مفتوحة في kun بوسم queue"),
        S("ask", "Can its author write to the repo?", "هل لكاتبها حق الكتابة في المستودع؟", undefined, undefined, [
          B("no", "لا", [S("fail", "Refused: the queue is for the team", "تُرفض: الطابور للفريق")]),
          B("yes", "نعم", [S("step", "The owner is asked on the issue", "يُسأل المالك على القضية")]),
        ]),
        S("ask", "Did the owner answer yes or نعم?", "هل أجاب المالك بـ yes أو نعم؟", undefined, undefined, [
          B("not yet", "ليس بعد", [S("end", "It waits", "تنتظر")]),
          B("yes", "نعم", [S("step", "Claude Code runs it on the owner's Mac", "ينفّذها Claude Code على حاسوب المالك")]),
        ]),
        S("end", "The issue is labelled done or failed", "تُوسم القضية بأنها تمّت أو فشلت"),
      ],
    },
    {
      head: T("Limits", "الحدود"),
      items: [
        T("Five runs a day, 30 minutes each at most.", "خمسة تشغيلات في اليوم، و30 دقيقة لكل منها كحد أقصى."),
        T("Editing the issue after the question cancels the yes.", "تعديل القضية بعد السؤال يلغي الموافقة."),
        T("The owner starts the queue himself. It does not run on a timer yet.", "يشغّل المالك الطابور بنفسه. ولا يعمل بموعد بعد."),
      ],
    },
  ],
}

const JOBS_PAGE: Page = {
  id: "order-doors-jobs",
  parent: "order-doors",
  title: T("Jobs", "المهام"),
  lead: T("Work nobody has to ask for: cron jobs that start by the clock.", "عمل لا يحتاج إلى من يطلبه: مهام مجدولة تبدأ في موعدها."),
  blocks: [
    {
      head: T("Where they run", "أين تعمل"),
      items: [
        T("This Mac: launchd, the system's own scheduler.", "هذا الحاسوب: launchd، مجدول النظام نفسه."),
        T("Hermes: small scripts that post their result to Slack.", "Hermes: نصوص صغيرة ترسل نتيجتها إلى Slack."),
        T("GitHub Actions and Cloudflare: jobs that run without the Mac.", "GitHub Actions وCloudflare: مهام تعمل بلا الحاسوب."),
      ],
    },
    {
      head: T("When a job on the Mac misses or fails", "حين تفوت مهمة على الحاسوب أو تفشل"),
      flow: [
        S("start", "A supervisor looks every 5 minutes", "مراقب يفحص كل 5 دقائق"),
        S("ask", "Did the job miss its time or fail?", "هل فات المهمة موعدها أو فشلت؟", undefined, undefined, [
          B("no", "لا", [S("end", "Nothing to do", "لا شيء يُفعل")]),
          B("yes", "نعم", [S("step", "It runs the job again, if the job allows it", "يعيد تشغيل المهمة، إن كانت تسمح بذلك")]),
        ]),
        S("ask", "Is it still broken?", "هل ما زالت معطلة؟", undefined, undefined, [
          B("no", "لا", [S("end", "The job is fine again", "عادت المهمة سليمة")]),
          B("yes", "نعم", [S("end", "One GitHub issue and one Slack message", "قضية واحدة على GitHub ورسالة واحدة على Slack")]),
        ]),
      ],
    },
    {
      head: T("In the app", "في التطبيق"),
      lines: [T("Settings, then Jobs, lists every job with its health. From there you can run one, pause it, resume it or read its log.", "الإعدادات ثم المهام تعرض كل مهمة وحالتها. ومن هناك تشغّل مهمة أو توقفها أو تستأنفها أو تقرأ سجلها.")],
      track: [
        R("Every scheduled job in one list", "كل المهام المجدولة في قائمة واحدة", "jobs/actions.ts jobsList", "works"),
        R("Run, pause and resume", "تشغيل وإيقاف واستئناف", "jobs/actions.ts jobsRun", "works"),
      ],
    },
  ],
}

const WHATSAPP_PAGE: Page = {
  id: "order-doors-whatsapp",
  parent: "order-doors",
  title: T("WhatsApp", "واتساب"),
  lead: T("The owner sends a short command to himself on WhatsApp, and the Mac answers. No model is involved.", "يرسل المالك أمراً قصيراً إلى نفسه على WhatsApp، فيجيب الحاسوب. ولا يتدخل أي نموذج."),
  blocks: [
    {
      head: T("From a message to an answer", "من الرسالة إلى الإجابة"),
      flow: [
        S("start", "A message in the owner's own chat", "رسالة في محادثة المالك مع نفسه"),
        S("step", "Hermes receives it on the Mac", "يستقبلها Hermes على الحاسوب"),
        S("step", "It runs the fixed command the message names", "يشغّل الأمر الثابت الذي تسمّيه الرسالة"),
        S("end", "The result comes back in the same chat", "تعود النتيجة في المحادثة نفسها"),
      ],
    },
    {
      head: T("Limits", "الحدود"),
      items: [
        T("Only the owner's number can give a command.", "رقم المالك وحده يستطيع إعطاء أمر."),
        T("A command must finish in 30 seconds.", "يجب أن ينتهي الأمر خلال 30 ثانية."),
        T("It cannot start a Claude Code run yet. That works from Slack only.", "لا يستطيع بدء تشغيل Claude Code بعد. فذلك يعمل من Slack فقط."),
      ],
    },
  ],
}

const SLACK_PAGE: Page = {
  id: "order-doors-slack",
  parent: "order-doors",
  title: T("Slack", "سلاك"),
  lead: T("Ask in Slack, and Claude Code does the work on the Mac and answers in the same thread.", "اطلب في Slack، فينجز Claude Code العمل على الحاسوب ويجيب في السلسلة نفسها."),
  blocks: [
    {
      head: T("From a message to an answer", "من الرسالة إلى الإجابة"),
      flow: [
        S("start", "A message to the bot", "رسالة إلى البوت"),
        S("step", "Hermes reads it with a free model", "يقرأها Hermes بنموذج مجاني"),
        S("ask", "Is it real work?", "هل هي عمل فعلي؟", undefined, undefined, [
          B("no", "لا", [S("end", "Hermes answers by itself", "يجيب Hermes بنفسه")]),
          B("yes", "نعم", [S("step", "The bridge picks the repo and the lane from the words", "يختار الجسر المستودع والمسار من الكلمات")]),
        ]),
        S("step", "Claude Code runs it on the Mac", "ينفّذها Claude Code على الحاسوب"),
        S("end", "The answer arrives in the thread. A follow-up there continues the same session", "تصل الإجابة في السلسلة. والمتابعة فيها تكمل الجلسة نفسها"),
      ],
    },
    {
      head: T("Limits", "الحدود"),
      items: [
        T("Only the listed Slack users, the owner by default.", "مستخدمو Slack المذكورون فقط، والمالك افتراضياً."),
        T("One run at a time, 15 a day, 30 minutes each at most.", "تشغيل واحد في كل مرة، و15 في اليوم، و30 دقيقة لكل منها كحد أقصى."),
        T("Risky actions are refused, never waved through.", "تُرفض الأفعال الخطرة، ولا تُمرَّر أبداً."),
      ],
    },
  ],
}

const TERMINAL_PAGE: Page = {
  id: "order-doors-terminal",
  parent: "order-doors",
  title: T("Terminal", "الطرفية"),
  lead: T("Claude Code in a terminal. About 97% of all requests start here.", "Claude Code في الطرفية. ومنها يبدأ نحو 97% من الطلبات."),
  blocks: [
    {
      head: T("From a prompt to the work", "من الطلب إلى العمل"),
      flow: [
        S("start", "You type a prompt and press Enter", "تكتب طلباً وتضغط Enter"),
        S("step", "A hook finds the repos, blocks and skills your words name", "يجد خطاف المستودعات والبلوكات والمهارات التي تسمّيها كلماتك"),
        S("step", "It adds a one-line hint: which lane, which repo, which block", "يضيف تلميحاً من سطر واحد: أي مسار وأي مستودع وأي بلوك"),
        S("end", "Claude Code decides and does the work", "يقرر Claude Code وينجز العمل"),
      ],
    },
    {
      head: T("Good to know", "من المفيد أن تعرف"),
      items: [
        T("The hint never blocks a prompt. It has 3 seconds, then the prompt goes on without it.", "لا يوقف التلميح أي طلب. أمامه 3 ثوانٍ، ثم يمضي الطلب بدونه."),
        T("It shares its word list with the gate, so both learn the same words.", "يشترك مع البوابة في قائمة الكلمات، فيتعلم الاثنان الكلمات نفسها."),
        T("It names a department only when your words do.", "لا يسمّي قسماً إلا إذا سمّته كلماتك."),
      ],
    },
  ],
}

export const DOORS: Page[] = [DOORS_PAGE, CHAT_PAGE, HOME_PAGE, TYPING_PAGE, VOICE_PAGE, SEND_PAGE, AFTER_PAGE, ISSUES_PAGE, JOBS_PAGE, WHATSAPP_PAGE, SLACK_PAGE, TERMINAL_PAGE]
