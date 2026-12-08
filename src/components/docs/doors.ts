// docs/doors — station 1 of the order chain: the chat door, typed and spoken, traced to the code that does each step.
// Every code reference is a path under src/components (chat/content.tsx:1073 = src/components/chat/content.tsx line 1050).
// The other doors (terminal, Slack/WhatsApp, GitHub issue) are kept short in the last section, as the future plan.
import type { FlowStep, Page, Status, Text, Track } from "./config"

const T = (en: string, ar: string): Text => ({ en, ar })
const S = (kind: FlowStep["kind"], en: string, ar: string, code?: string, status?: Status, branches?: FlowStep["branches"]): FlowStep => ({
  kind,
  text: T(en, ar),
  ...(code ? { code } : {}),
  ...(status ? { status } : {}),
  ...(branches ? { branches } : {}),
})
const B = (en: string, ar: string, steps: FlowStep[]) => ({ label: T(en, ar), steps })
const R = (en: string, ar: string, code: string, status: Status): Track => ({ text: T(en, ar), code, status })

/** Tapping one of the three home options. */
const OPTION_FLOW: FlowStep[] = [
  S("start", "Empty chat: up to three options", "محادثة فارغة: حتى ثلاثة خيارات", "chat/options.ts:106"),
  S("ask", "Which kind of row?", "ما نوع الصف؟", "chat/content.tsx:673", undefined, [
    B("formula", "صيغة", [S("step", "The station script fills the box", "يملأ نص المحطة المربع", "chat/content.tsx:810"), S("end", "Nothing sent: read, then Enter", "لا يُرسل شيء: اقرأ ثم Enter")]),
    B("quick action", "إجراء سريع", [S("step", "The prompt fills the box, then refine rewrites it", "يملأ الطلب المربع ثم تعيد صياغته التحسين", "chat/options.ts:55", "works"), S("end", "⌘Z brings your words back", "⌘Z يعيد كلماتك")]),
    B("your repeated ask", "طلبك المتكرر", [S("step", "The prompt fills the box as it was", "يملأ الطلب المربع كما كان", "gate/pool-pure.ts:73"), S("end", "Edit or press Enter", "عدّل أو اضغط Enter")]),
    B("For you", "لك", [S("end", "An update, a link, a setting, or a department switch and a fill", "تحديث أو رابط أو إعداد أو تبديل قسم مع ملء", "chat/content.tsx:673")]),
    B("✕", "✕", [S("end", "Hidden for this visit, logged as dismiss", "يُخفى في هذه الزيارة ويُسجَّل كرفض", "chat/suggestions.tsx:129")]),
  ]),
]

/** The voice path, from the mic to text in the box. */
const VOICE_FLOW: FlowStep[] = [
  S("start", "Tap the mic", "اضغط الميكروفون", "voice/content.tsx:64"),
  S("ask", "Is the speech model on this computer?", "هل نموذج الكلام على هذا الحاسوب؟", "voice/content.tsx:88", undefined, [
    B("no", "لا", [S("step", "The button offers the 141 MB model download", "يعرض الزر تنزيل النموذج 141 MB", "voice/model.rs:44"), S("end", "Download, then tap again", "نزّل ثم اضغط مرة أخرى")]),
    B("not built", "غير مضمَّن", [S("fail", "The mic is disabled in this build", "الميكروفون معطّل في هذه النسخة", "voice/rust.rs:231")]),
    B("yes", "نعم", [S("step", "Recording; tap again to stop", "تسجيل؛ اضغط مرة أخرى للإيقاف", "voice/actions.ts:213")]),
  ]),
  S("step", "whisper.cpp (base) transcribes on this computer, 16 kHz", "يحوّل whisper.cpp (base) الكلام إلى نص على هذا الحاسوب بتردد 16 kHz", "voice/rust.rs:220", "works"),
  S("ask", "Was speech heard?", "هل سُمع كلام؟", "voice/audio.rs:8", undefined, [
    B("under 0.3 s", "أقل من 0.3 ث", [S("fail", "“The recording is too short”", "«التسجيل قصير جداً»")]),
    B("silence", "صمت", [S("fail", "“No speech was heard”", "«لم يُسمع كلام»")]),
    B("empty text", "نص فارغ", [S("fail", "Dropped silently", "يُهمل بصمت", "voice/content.tsx:72", "gap")]),
    B("text", "نص", [S("step", "Arabic or English detected; the page language only breaks a tie", "تُكتشف العربية أو الإنجليزية؛ ولغة الصفحة تحسم الالتباس فقط", "voice/engine.rs:216")]),
  ]),
  S("step", "The words are added to what is already in the box", "تُضاف الكلمات إلى ما في المربع", "chat/composer.tsx:872"),
  S("end", "Not sent: you edit, then press Enter", "لا تُرسل: تعدّل ثم تضغط Enter"),
]

/** From Enter to the run: the heart of the door. */
const SEND_FLOW: FlowStep[] = [
  S("start", "Enter (Shift+Enter is a new line)", "Enter (و Shift+Enter سطر جديد)", "chat/composer.tsx:847"),
  S("step", "Empty or busy: nothing happens. Otherwise source = voice if your last dictation is still in the text, else typed; chips become a References block", "فارغ أو مشغول: لا شيء. وإلا فالمصدر voice إن بقي آخر إملاء في النص وإلا typed؛ وتصير الشرائح كتلة مراجع", "chat/composer.tsx:418"),
  S("ask", "Where are you?", "أين أنت؟", "chat/content.tsx:1069", undefined, [
    B("stage chat, first reply", "محادثة مرحلة، أول رد", [S("end", "Opens that stage's discussion; no gate", "تفتح نقاش تلك المرحلة؛ بلا بوابة", "chat/content.tsx:1072")]),
    B("new chat", "محادثة جديدة", [
      S("ask", "Do your words match a formula (≥ 0.6)?", "هل تطابق كلماتك صيغة (≥ 0.6)؟", "chat/options.ts:124", undefined, [
        B("yes", "نعم", [S("step", "The formula fills the box (may switch department)", "تملأ الصيغة المربع (وقد يتبدّل القسم)", "chat/content.tsx:974"), S("end", "Nothing sent: read it, Enter again", "لا يُرسل شيء: اقرأها ثم Enter مرة أخرى")]),
        B("no", "لا", [S("step", "Gate mode: full", "وضع البوابة: full", "chat/content.tsx:751")]),
      ]),
    ]),
    B("reply, filled formula", "رد أو صيغة مملوءة", [S("step", "Gate mode: record — corrected and recorded, not re-routed", "وضع البوابة: record — يُصحَّح ويُسجَّل دون إعادة توجيه", "gate/actions.ts:360")]),
    B("task, work order, composed card", "مهمة أو أمر عمل أو بطاقة", [S("end", "Sent with no gate", "يُرسل بلا بوابة", "chat/content.tsx:751")]),
  ]),
  S("step", "“Ask Codex to …” on a first message moves the target to that agent", "«اطلب من Codex …» في الرسالة الأولى ينقل الهدف إلى ذلك الوكيل", "chat/target-pure.ts:99", "gap"),
  S("step", "Score departments: keyword 3, skill 2, repo 1, misroute −3; pick at 2 with a lead of 1", "تسجيل نقاط الأقسام: كلمة 3 ومهارة 2 ومستودع 1 وخطأ توجيه −3؛ الاختيار عند 2 وتقدّم 1", "intent/read.rs:878"),
  S("ask", "Fewer than 3 words, or no department?", "أقل من 3 كلمات، أو بلا قسم؟", "intent/read.rs:727", undefined, [
    B("loose", "فضفاض", [
      S("step", "Brief from the front layer (Haiku); if it is off or fails, refine: one plan-mode sonnet turn, up to 240 s", "الموجز من الطبقة الأمامية (Haiku)؛ وإن كانت موقوفة أو فشلت، التحسين: دورة sonnet واحدة بوضع الخطة حتى 240 ث", "chat/rust.rs:1680", "gap"),
      S("step", "Refine fails → the words go as they are", "فشل التحسين ← تذهب الكلمات كما هي", "gate/actions.ts:342"),
    ]),
    B("clear", "واضح", [S("step", "No refine", "بلا تحسين", "gate/actions.ts:356")]),
  ]),
  S("ask", "Did the gate leave it open (no department, no formula, or loose)?", "هل تركتها البوابة مفتوحة (بلا قسم أو بلا صيغة أو فضفاضة)؟", "front/flow.ts:14", undefined, [
    B("yes", "نعم", [S("step", "The front layer (Haiku, 12 s) may answer a greeting, open the split card, or fill the department and route; the gate's own pick stands. A private department is never offered a split", "قد تجيب الطبقة الأمامية (Haiku، 12 ث) عن تحية، أو تفتح بطاقة التقسيم، أو تملأ القسم والمسار؛ وتبقى خيارات البوابة. والقسم الخاص لا يُعرض عليه تقسيم", "front/flow.ts:73"), S("step", "Any failure, or the setting off → the message goes on as before", "أي فشل، أو الإعداد موقوف ← تمضي الرسالة كما كانت", "front/rust.rs:194")]),
    B("no", "لا", [S("step", "No call; the gate's placement stands", "بلا نداء؛ ويبقى توجيه البوابة", "front/flow.ts:14")]),
  ]),
  S("step", "The standard prompt: Task, Context, References, Constraints, Deliverable", "الطلب القياسي: المهمة والسياق والمراجع والقيود والمُخرَج", "gate/pure.ts:87"),
  S("step", "A ledger line in ~/.kun/machine/prompts.jsonl (typed or voice)", "سطر في السجل ~/.kun/machine/prompts.jsonl (typed أو voice)", "gate/rust.rs:306"),
  S("ask", "Did the gate pick another department?", "هل اختارت البوابة قسماً آخر؟", "chat/content.tsx:574", undefined, [
    B("yes", "نعم", [S("step", "The chat moves; a “moved to …” note leads the prompt", "تنتقل المحادثة؛ وملاحظة «نُقل إلى …» تتصدر الطلب", "chat/rust.rs:1433")]),
    B("no", "لا", [S("step", "The selected department stands", "يبقى القسم المختار", "intent/read.rs:764")]),
  ]),
  S("ask", "Can the run start?", "هل يبدأ التشغيل؟", "chat/rust.rs:605", undefined, [
    B("private data, non-Claude target", "بيانات خاصة وهدف غير Claude", [S("fail", "Refused before it starts", "يُرفض قبل أن يبدأ", "chat/rust.rs:663")]),
    B("Claude unavailable", "Claude غير متاح", [S("step", "One fallback to a ready free route; private work never moves", "رجوع واحد إلى مسار مجاني جاهز؛ والعمل الخاص لا ينتقل", "chat/rust.rs:748")]),
    B("gate threw", "تعطلت البوابة", [S("step", "Your raw words are sent, unrecorded", "تُرسل كلماتك الخام دون تسجيل", "chat/content.tsx:581")]),
    B("yes", "نعم", [S("step", "Claude Code on the route's model and effort, in the repo checkout", "Claude Code بنموذج المسار وجهده، داخل نسخة المستودع", "chat/rust.rs:408")]),
  ]),
  S("end", "The answer streams into the chat", "تتدفق الإجابة في المحادثة"),
]

/** What can happen after the run starts. */
const AFTER_FLOW: FlowStep[] = [
  S("start", "The run is streaming", "التشغيل يتدفق"),
  S("ask", "How does it end?", "كيف ينتهي؟", "chat/content.tsx:429", undefined, [
    B("you press stop", "تضغط إيقاف", [S("end", "Stopped; the ledger records fail", "يتوقف؛ ويسجّل السجل fail", "chat/content.tsx:549")]),
    B("error", "خطأ", [S("end", "The error and a Retry button; Retry on a first message re-runs the full gate", "الخطأ وزر إعادة المحاولة؛ وإعادة الرسالة الأولى تعيد البوابة كاملة", "chat/content.tsx:613")]),
    B("a plan", "خطة", [S("end", "Accept sends the go-ahead on the working route", "القبول يرسل الإذن على مسار العمل", "chat/accept.ts:29")]),
    B("questions", "أسئلة", [S("end", "The wizard replaces the box; answers go to the same session", "يحل المعالج محل المربع؛ وتذهب الإجابات إلى الجلسة نفسها", "chat/content.tsx:1089")]),
    B("an answer", "إجابة", [
      S("step", "Voice in → the summary is spoken (OS voice, 300 chars)", "دخل بالصوت ← يُقرأ الملخص (صوت النظام، 300 حرف)", "chat/content.tsx:467"),
      S("end", "Split into steps, when 2+ departments scored", "تقسيم إلى خطوات، إذا سجّل قسمان أو أكثر", "gabriel/pure.ts:21"),
    ]),
  ]),
]

const TRACK: Track[] = [
  R("Department, sub, repo and block selects under the box; each remembers its choice", "قوائم القسم والقسم الفرعي والمستودع والبلوك تحت المربع؛ وكل منها يتذكر اختياره", "chat/context.tsx:173", "works"),
  R("Home options: at most three, board first, ✕ hides one", "خيارات البداية: ثلاثة على الأكثر، اللوحة أولاً، و✕ يخفي واحداً", "chat/options.ts:106", "works"),
  R("Formula match fills the box instead of sending", "مطابقة الصيغة تملأ المربع بدل الإرسال", "chat/content.tsx:1073", "works"),
  R("Full gate on a first message, record on a reply", "بوابة كاملة للرسالة الأولى، وتسجيل للرد", "chat/content.tsx:751", "works"),
  R("Voice transcribed on this computer, Arabic and English", "الصوت يُحوَّل إلى نص على هذا الحاسوب، بالعربية والإنجليزية", "voice/rust.rs:220", "works"),
  R("Spoken summary when you asked by voice", "ملخص منطوق حين تسأل بالصوت", "chat/content.tsx:467", "works"),
  R("Refine shows nothing while it runs and no error if it fails", "التحسين لا يُظهر شيئاً أثناء عمله ولا خطأ إن فشل", "chat/composer.tsx:201", "gap"),
  R("Stop while the gate prepares does not cancel refine: it can take up to 240 s to stop", "الإيقاف أثناء تحضير البوابة لا يلغي التحسين: قد يستغرق حتى 240 ث", "chat/rust.rs:1656", "gap"),
  R("“Ask Codex to …” changes the saved target for later chats too", "«اطلب من Codex …» يغيّر الهدف المحفوظ للمحادثات اللاحقة أيضاً", "chat/target-pure.ts:74", "gap"),
  R("A dictation that fills a formula is recorded as typed, and gets no spoken reply", "الإملاء الذي يملأ صيغة يُسجَّل كمكتوب ولا ينال رداً منطوقاً", "chat/composer.tsx:420", "gap"),
  R("Voice does not use the department's hotwords (no department is passed)", "الصوت لا يستخدم كلمات القسم المفضلة (لا يُمرَّر القسم)", "voice/content.tsx:71", "gap"),
  R("Read-aloud has no switch in the app", "القراءة بصوت عالٍ بلا مفتاح في التطبيق", "menu/use-read-aloud.ts:31", "gap"),
  R("No offline message: an offline send fails as a run error", "لا رسالة لانقطاع الشبكة: الإرسال دون اتصال يفشل كخطأ تشغيل", "chat/content.tsx:1241", "gap"),
  R("Terminal, Slack/WhatsApp and issue asks get a department from the gate", "طلبات الطرفية وSlack/WhatsApp والقضايا تنال قسماً من البوابة", "kun#269", "planned"),
]

export const DOORS: Page = {
  id: "order-doors",
  parent: "order",
  title: T("Doors", "الأبواب"),
  lead: T(
    "The chat is the door: one box takes what you type and what you say, and only it passes through the gate. Every step below names the code that does it.",
    "المحادثة هي الباب: مربع واحد يأخذ ما تكتبه وما تقوله، وهو وحده يمرّ عبر البوابة. وكل خطوة أدناه تذكر الكود الذي ينفّذها.",
  ),
  blocks: [
    {
      head: T("The empty chat", "المحادثة الفارغة"),
      items: [
        T("A greeting, then the box. Under the box, one line of selects. Under that, up to three options.", "تحية ثم المربع. وتحت المربع سطر من القوائم. وتحته حتى ثلاثة خيارات."),
        T("Inside the box: + on one side (images, videos, audio, documents, WhatsApp), the mic, and one round button — send, stop while a run is busy, or the gear when the box is empty.", "داخل المربع: + في جانب (صور وفيديو وصوت ومستندات وWhatsApp)، والميكروفون، وزر دائري واحد — إرسال، أو إيقاف أثناء التشغيل، أو الترس حين يكون المربع فارغاً."),
        T("There are no tabs on the chat itself. The gear opens the department's panel, and its tabs (support desk, CRM, sales, social) come from the department's settings in kun; video shows its film strip instead.", "لا تبويبات في المحادثة نفسها. الترس يفتح لوحة القسم، وتبويباتها (مكتب الدعم وCRM والمبيعات والتواصل) تأتي من إعدادات القسم في kun؛ والفيديو يعرض شريط أفلامه بدلاً منها."),
        T("Who answers (Kun, Claude Code, Codex, a web seat) is set in Settings, not on this screen.", "من يجيب (كن أو Claude Code أو Codex أو مقعد ويب) يُضبط في الإعدادات، لا في هذه الشاشة."),
      ],
    },
    {
      head: T("The selects", "القوائم"),
      items: [
        T("Department — the ones your profile allows; it starts at your saved department and is saved when you change it.", "القسم — ما يسمح به ملفك؛ يبدأ بقسمك المحفوظ ويُحفظ حين تغيّره."),
        T("Sub-department — only when the department has subs; “All of …” by default; remembered per department.", "القسم الفرعي — فقط إن كان للقسم أقسام فرعية؛ «كل …» افتراضياً؛ ويُتذكر لكل قسم."),
        T("Repo — hogwarts, mkan, codebase, kun, machine, marketing, crm, catalog, filtered by your profile; remembered per department. A repo not on this computer is cloned when you pick it.", "المستودع — hogwarts وmkan وcodebase وkun وmachine وmarketing وcrm وcatalog بحسب ملفك؛ ويُتذكر لكل قسم. والمستودع غير الموجود على الحاسوب يُستنسخ حين تختاره."),
        T("Block — only when the repo has blocks; “Whole repo” by default; remembered per repo. With no block chosen, the run guesses one from your words.", "البلوك — فقط إن كان للمستودع بلوكات؛ «المستودع كله» افتراضياً؛ ويُتذكر لكل مستودع. وبلا اختيار يُخمَّن البلوك من كلماتك."),
      ],
    },
    {
      head: T("The options", "الخيارات"),
      lines: [
        T(
          "At most three rows. Items for you come first, then the department's board; your own repeated asks (sent twice or more) fill a free slot. A tap never sends: it fills the box, and you press Enter.",
          "ثلاثة صفوف على الأكثر. ما يخصك أولاً، ثم لوحة القسم؛ وطلباتك المتكررة (أُرسلت مرتين أو أكثر) تملأ الخانة الفارغة. واللمس لا يرسل أبداً: يملأ المربع، وأنت تضغط Enter.",
        ),
      ],
      flow: OPTION_FLOW,
    },
    {
      head: T("Typing", "الكتابة"),
      items: [
        T("Enter sends; Shift+Enter is a new line. Up to 4,000 characters; the box follows the direction of what you write.", "Enter يرسل؛ وShift+Enter سطر جديد. حتى 4,000 حرف؛ ويتبع المربع اتجاه ما تكتب."),
        T("/ opens the menu: formulas first, then the department's skills, then the rest. A formula fills the box; a skill inserts /name.", "/ تفتح القائمة: الصيغ أولاً، ثم مهارات القسم، ثم البقية. الصيغة تملأ المربع؛ والمهارة تُدرج /name."),
        T("Grey text after a short pause finishes the sentence from your past asks; Tab takes it. After three words a chip may offer a formula or a skill; Tab takes it, Esc drops it.", "النص الرمادي بعد توقف قصير يكمل الجملة من طلباتك السابقة؛ وTab يأخذه. وبعد ثلاث كلمات قد تقترح شريحة صيغة أو مهارة؛ Tab يأخذها وEsc يتركها."),
        T("⌘Z brings back your own words after a fill or a refine. Arabic input methods are left alone while composing.", "⌘Z يعيد كلماتك بعد الملء أو التحسين. ولوحات إدخال العربية تُترك أثناء التركيب."),
        T("Files from + and repos you picked ride the message as a References block, after your words; the gate scores only your words.", "الملفات من + والمستودعات المختارة ترافق الرسالة ككتلة مراجع بعد كلماتك؛ والبوابة تقيّم كلماتك فقط."),
      ],
    },
    {
      head: T("Voice", "الصوت"),
      lines: [
        T(
          "Tap to start, tap to stop — there is no hold. The speech never leaves your computer, and the words land in the box; nothing is sent until you press Enter.",
          "اضغط للبدء واضغط للإيقاف — لا ضغط مطوّل. والكلام لا يغادر حاسوبك، والكلمات تقع في المربع؛ ولا يُرسل شيء حتى تضغط Enter.",
        ),
      ],
      flow: VOICE_FLOW,
    },
    {
      head: T("Text and voice together", "النص والصوت معاً"),
      items: [
        T("Mix them freely: type, speak, edit. Each dictation is added to what is already there.", "امزجهما بحرية: اكتب وتكلّم وعدّل. وكل إملاء يُضاف إلى ما هو موجود."),
        T("The message counts as voice when your last dictation is still in the text, even with typing around it. Change those words and it counts as typed.", "تُعدّ الرسالة صوتاً إذا بقي آخر إملاء في النص، حتى مع كتابة حوله. وإن غيّرت تلك الكلمات تُعدّ مكتوبة."),
        T("Voice in means a short spoken summary out, read by your computer's own voice.", "الصوت داخلاً يعني ملخصاً منطوقاً قصيراً خارجاً، بصوت حاسوبك نفسه."),
      ],
    },
    {
      head: T("From Enter to the run", "من Enter إلى التشغيل"),
      flow: SEND_FLOW,
    },
    {
      head: T("After the run starts", "بعد أن يبدأ التشغيل"),
      flow: AFTER_FLOW,
    },
    {
      head: T("Every route", "كل المسارات"),
      items: [
        T("Tap a formula option → filled → Enter → recorded, runs on the formula's own route and model.", "لمس خيار صيغة ← ملء ← Enter ← تسجيل، ويعمل بمسار الصيغة ونموذجها."),
        T("Tap a quick action → filled and refined → Enter → full gate.", "لمس إجراء سريع ← ملء وتحسين ← Enter ← بوابة كاملة."),
        T("New chat, words match a formula → filled, not sent → Enter → recorded.", "محادثة جديدة وكلمات تطابق صيغة ← ملء دون إرسال ← Enter ← تسجيل."),
        T("New chat, loose words → brief (front layer, else refine) → standard prompt → run.", "محادثة جديدة وكلمات فضفاضة ← موجز (الطبقة الأمامية، وإلا التحسين) ← طلب قياسي ← تشغيل."),
        T("New chat, clear words → standard prompt → run, no refine.", "محادثة جديدة وكلمات واضحة ← طلب قياسي ← تشغيل بلا تحسين."),
        T("The gate picks another department → the chat moves there, with a note.", "البوابة تختار قسماً آخر ← تنتقل المحادثة إليه مع ملاحظة."),
        T("“Ask Codex to …” → the run goes to Codex.", "«اطلب من Codex …» ← يذهب التشغيل إلى Codex."),
        T("Reply in a chat → corrected and recorded, same session.", "رد في محادثة ← تصحيح وتسجيل في الجلسة نفسها."),
        T("Plan → Accept → the work runs. Questions → the wizard → answers return.", "خطة ← قبول ← يعمل التنفيذ. أسئلة ← المعالج ← تعود الإجابات."),
        T("Stage chat, task run, work order, composed card → no gate.", "محادثة مرحلة أو تشغيل مهمة أو أمر عمل أو بطاقة مركّبة ← بلا بوابة."),
        T("Voice → text in the box → Enter → as typed, but recorded as voice and answered aloud.", "صوت ← نص في المربع ← Enter ← كالمكتوب، لكنه يُسجَّل صوتاً ويُجاب عنه بصوت."),
        T("Voice too short, silent or empty → a message or nothing; nothing is sent.", "صوت قصير أو صامت أو فارغ ← رسالة أو لا شيء؛ ولا يُرسل شيء."),
        T("Stop, error, private data on a non-Claude target, Claude down → see the flows above.", "إيقاف أو خطأ أو بيانات خاصة لهدف غير Claude أو تعطّل Claude ← انظر المخططات أعلاه."),
        T("A resumed chat keeps its department, sub and block.", "المحادثة المستأنفة تحتفظ بقسمها وقسمها الفرعي وبلوكها."),
      ],
    },
    {
      head: T("Solution tracking", "تتبّع الحلول"),
      lines: [T("Each behaviour of this door, the code that does it, and whether it works today.", "كل سلوك لهذا الباب، والكود الذي ينفّذه، وهل يعمل اليوم.")],
      track: TRACK,
    },
    {
      head: T("What is written where", "ما يُكتب وأين"),
      items: [
        T("~/.kun/machine/prompts.jsonl — one line before the run (source typed or voice), one when it finishes.", "~/.kun/machine/prompts.jsonl — سطر قبل التشغيل (المصدر typed أو voice) وسطر عند انتهائه."),
        T("The team hub — only a redacted copy, uploaded every minute once you are signed in.", "مركز الفريق — نسخة منقّحة فقط، تُرفع كل دقيقة بعد تسجيل دخولك."),
        T("Your repeated asks are rebuilt from the ledger after every line; they feed the options and the grey text.", "طلباتك المتكررة يُعاد بناؤها من السجل بعد كل سطر؛ وتغذي الخيارات والنص الرمادي."),
      ],
    },
    {
      head: T("Future plan: the other doors", "الخطة المستقبلية: الأبواب الأخرى"),
      lines: [
        T(
          "Three more doors already reach a Claude Code run, but none passes through the gate, so none gets a department or a formula. Bringing them through the gate is the plan on kun#269.",
          "ثلاثة أبواب أخرى تصل إلى تشغيل Claude Code، لكن لا يمرّ أيّ منها عبر البوابة، فلا ينال قسماً ولا صيغة. وإدخالها عبر البوابة هو الخطة في kun#269.",
        ),
      ],
      items: [
        T("Terminal — every Claude Code prompt fires a hook that picks a lane, repos and blocks and prints a kun-route hint. About 97% of all asks come this way.", "الطرفية — كل طلب في Claude Code يُطلق خطافاً يختار المسار والمستودعات والبلوكات ويطبع تلميح kun-route. ونحو 97% من الطلبات تأتي من هنا."),
        T("Slack or WhatsApp — Hermes reads the message with a free model and hands real work to a bridge: the owner only, one run at a time, 15 a day.", "Slack أو WhatsApp — يقرأ Hermes الرسالة بنموذج مجاني ويسلّم العمل الفعلي إلى جسر: المالك فقط، وتشغيل واحد في كل مرة، و15 في اليوم."),
        T("GitHub issue — an open issue labelled queue runs after the approver's yes or «نعم», 5 a day; editing the issue voids the yes.", "قضية GitHub — القضية المفتوحة بوسم queue تعمل بعد «yes» أو «نعم» من الموافِق، 5 في اليوم؛ وتعديل القضية يُبطل الموافقة."),
      ],
    },
  ],
}
