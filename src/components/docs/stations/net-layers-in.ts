// docs/stations/net-layers-in — the first six layers of the chat network: from the door to the first reader.
import { T } from "./helpers.ts"
import { layer, node, type NetLayer } from "./net-types.ts"
import { DEPTS } from "./net-scene.ts"

const HOME = { where: T("You change it on the home screen, under or above the box.", "تغيّره في الشاشة الرئيسية، تحت المربع أو فوقه.") }
const GEAR = { where: T("It is in the gear's panel on the home screen.", "تجده في لوحة الترس في الشاشة الرئيسية.") }

export const LAYERS_IN: NetLayer[] = [
  layer("door", ["Door", "الباب"], [
    node("door:type", ["You type", "تكتب"], ["Words in the box, then Enter.", "كلمات في المربع، ثم Enter."], "chat/chat-submit.ts submitText", "It goes through the gate"),
    node("door:hold", ["Hold Space", "الضغط على المسافة"], ["Hold, speak, let go: your words land in the box.", "اضغط وتكلم ثم ارفع إصبعك، فتنزل كلماتك في المربع."], "voice/content.tsx VoiceDictation", "Hold Space and speak", { model: "hear" }),
    node("door:live", ["Live talk", "محادثة صوتية"], ["Speech to speech. It has its own quick model and skips the gate.", "صوت مقابل صوت. لها نموذجها السريع ولا تمر بالبوابة."], "voice/converse-host.tsx ConverseHost", "Tap the waveform to talk", { model: "hear" }),
    node("door:option", ["A home option", "خيار جاهز"], ["One of the three ready requests on the home screen.", "أحد الطلبات الثلاثة الجاهزة في الشاشة الرئيسية."], "chat/chat-options.ts pickOption", "Tap one, or go on"),
    node("door:newtab", ["The New tab", "تبويب جديد"], ["Your choices in the gear's panel write the whole request.", "اختياراتك في لوحة الترس تكتب الطلب كاملاً."], "chat/use-start.ts startGear", "Fine-tune it in the New tab", GEAR),
    node("door:command", ["A /command", "أمر"], ["One of the chat's own commands, such as /status.", "أحد أوامر المحادثة نفسها، مثل /status."], "chat/command-parse.ts parseCommand", "Is it a command?"),
    node("door:stage", ["Task or film stage", "مهمة أو مرحلة"], ["The work is already described, so the gate has nothing to add.", "العمل موصوف مسبقاً، فلا تضيف البوابة شيئاً."], "chat/chat-route.ts sendRouted", "Straight to Run"),
  ]),
  layer("scene", ["Where you are", "أين أنت"], [
    node("scene:dept", ["Department", "القسم"], ["Whose work it is. It decides the tabs, the formulas and whether work is private.", "لمن العمل. يحدد التبويبات والصيغ وهل العمل خاص."], "chat/department-select.tsx DepartmentSelect", "Department", HOME),
    node("scene:repo", ["Repo", "المستودع"], ["Where the work happens. The run starts in its folder.", "أين يجري العمل. ويبدأ التشغيل في مجلده."], "chat/context.tsx cloneRepo", "Repo", HOME),
    node("scene:sub", ["Sub-department", "القسم الفرعي"], ["A part of the department. On Do, its own agent takes the turn.", "جزء من القسم. وفي «نفّذ» يتولى وكيله العمل."], "gear/focus-selects.tsx FocusSelects", "Sub-department", GEAR),
    node("scene:block", ["Block", "البلوك"], ["One feature of the repo. Its folder goes along in the context line.", "ميزة واحدة من المستودع. ويذهب مجلدها مع سطر السياق."], "gear/focus-selects.tsx FocusSelects", "Block", GEAR),
    node("scene:tabs", ["Tab choices", "اختيارات التبويب"], ["Format, voice, channel and other fine choices of the open tab.", "الصيغة والصوت والقناة وغيرها من اختيارات التبويب المفتوح."], "gear/panel.tsx stationCompose", "Fine-tune it in the New tab", GEAR),
    node("scene:attach", ["+ Attachments", "المرفقات"], ["Files, links or a WhatsApp chat, from the + menu or by dropping.", "ملفات أو روابط أو محادثة واتساب، من قائمة + أو بالإفلات."], "chat/composer-plus.tsx PlusMenu", "Press + to attach", HOME),
    node("scene:record", ["Client record", "سجل عميل"], ["A CRM record in the message turns the whole chat private.", "وجود سجل عميل في الرسالة يجعل المحادثة كلها خاصة."], "chat/private-pure.ts hasCrm", "Type @ for files", HOME),
  ]),
  layer("write", ["While you write", "أثناء الكتابة"], [
    node("write:ghost", ["Autocomplete", "الإكمال التلقائي"], ["Grey words finish your line. Tab takes them.", "كلمات رمادية تكمل سطرك. وTab يأخذها."], "gate/pool-pure.ts complete", "Grey words finish your line"),
    node("write:spell", ["Autocorrect", "التصحيح التلقائي"], ["Fixes your own names first, then common typos.", "يصحح أسماءك أولاً ثم الأخطاء الشائعة."], "chat/live-pure.ts liveFix", "Spelling is fixed as you go"),
    node("write:names", ["Keywords seen", "الكلمات المعروفة"], ["Underlines the repos, blocks and skills you name.", "يضع خطاً تحت المستودعات والبلوكات والمهارات التي تسمّيها."], "gate/spell.ts detectTerms", "Names are underlined"),
    node("write:hint", ["Intent hint", "تلميح القصد"], ["Says which detail is missing, with up to three answers to tap.", "يذكر التفصيل الناقص مع ثلاث إجابات على الأكثر."], "intent/hint.ts readHint", "It reads your intent"),
    node("write:offer", ["Formula or skill", "صيغة أو مهارة"], ["Offers a ready request or a skill after three words.", "يعرض طلباً جاهزاً أو مهارة بعد ثلاث كلمات."], "chat/keywords.ts shouldProbe", "A ready formula is offered"),
    node("write:at", ["@ files", "@ الملفات"], ["Names a file, folder, repo or record.", "يسمّي ملفاً أو مجلداً أو مستودعاً أو سجلاً."], "chat/mention-rows.ts mentionEntries", "Type @ for files"),
    node("write:slash", ["/ menu", "قائمة /"], ["Commands, formulas and skills by name.", "الأوامر والصيغ والمهارات بالاسم."], "chat/command-pure.ts commandEntries", "Type / for commands"),
    node("write:refine", ["Refine", "التحسين"], ["Rewrites your text, only when you ask.", "يعيد صياغة نصك حين تطلب فقط."], "chat/chat-fill.ts refineText", "Refine rewrites it", { model: "refine" }),
    node("write:whisper", ["Speech to text", "الصوت إلى نص"], ["Whisper, on this computer. The sound never leaves it.", "Whisper على هذا الجهاز. ولا يخرج الصوت منه."], "voice/actions.ts transcribe", "Hold Space and speak", { model: "hear" }),
    node("write:heard", ["Names put right", "ضبط الأسماء"], ["Fixes names that were heard wrong, from your own list.", "يصحح الأسماء التي سُمعت خطأً من قائمتك."], "chat/live-pure.ts polishDictation", "Known names are put right"),
    node("write:clean", ["Dictation cleanup", "تنظيف الإملاء"], ["Haiku fixes what was heard wrong. Skipped in a private department.", "يصحح Haiku ما سُمع خطأً. ويُتجاوز في القسم الخاص."], "voice/actions.ts voiceClean", "Hearing mistakes are fixed", { model: "clean" }),
  ]),
  layer("check", ["First checks", "الفحوص الأولى"], [
    node("check:privacy", ["Privacy stop", "حاجز الخصوصية"], ["Stops a client record from going to another agent or a chat site.", "يمنع سجل العميل من الذهاب إلى وكيل آخر أو موقع محادثة."], "chat/private-pure.ts privacyStop", "Is it private work for someone other than Claude?"),
    node("check:command", ["Command match", "مطابقة الأمر"], ["A chat command is answered in the app and goes no further.", "أمر المحادثة يُجاب داخل التطبيق ولا يمضي أبعد."], "chat/command-parse.ts parseCommand", "It is answered on the spot"),
    node("check:skill", ["Typed /skill", "مهارة مكتوبة"], ["Goes to the agent exactly as typed, so the gate stays out.", "تذهب إلى الوكيل كما كتبتها، فتبقى البوابة خارجها."], "chat/permission-pure.ts opensWithSlash", "Which message is it?"),
    node("check:formula", ["Formula match", "مطابقة الصيغة"], ["Looks for a ready request of the department.", "يبحث عن طلب جاهز في القسم."], "pack/actions.ts matchText", "Does a first message name a formula?"),
    node("check:who", ["Who is asked", "من المطلوب"], ["Reads an agent's name, or words like discuss and research.", "يقرأ اسم وكيل أو كلمات مثل ناقش وابحث."], "chat/seat-route-pure.ts routeBySeat", "“Ask Codex to …” moves it", { model: "who" }),
    node("check:reply", ["A reply", "ردّ"], ["Not a first message: department, route and lane stay as they are.", "ليست رسالة أولى: يبقى القسم والطريقة والمسار كما هي."], "front/flow.ts isFresh", "Corrected and recorded"),
  ]),
  layer("gate", ["Gate", "البوابة"], [
    node("gate:words", ["Words corrected", "تصحيح الكلمات"], ["The dictionary fixes whole words, then every word is scored.", "يصحح القاموس الكلمات ثم تُقيَّم كل كلمة."], "gate/prepare.rs run", "The gate reads every word"),
    ...DEPTS.map((d) => node(`gate:${d.id}`, [d.title.en, d.title.ar], [`Its score from keywords, skills, repos and phrases.${d.priv ? " Private work." : ""}`, `درجته من الكلمات والمهارات والمستودعات والعبارات.${d.priv ? " عمله خاص." : ""}`], "intent/scoring.rs score_depts", "The gate reads every word")),
    node("gate:formula", ["Prompt formula", "صيغة الطلب"], ["A ready request matched: it brings its own steps and route.", "تطابق طلب جاهز: يأتي بخطواته وطريقته."], "gate/formula.rs formula", "The gate reads every word"),
    node("gate:missing", ["What is missing", "ما ينقص"], ["Details the request needs. A ready request asks for them first.", "تفاصيل يحتاجها الطلب. والطلب الجاهز يسأل عنها أولاً."], "chat/start.ts Starter", "The formula asks, then runs"),
  ]),
  layer("reader", ["First reader", "القارئ الأول"], [
    node("reader:haiku", ["Haiku", "Haiku"], ["Reads what the gate left open, with secrets taken out.", "يقرأ ما تركته البوابة مفتوحاً بعد حذف الأسرار."], "front/actions.ts frontCall", "The first layer reads it", { model: "first" }),
    node("reader:local", ["2B, here", "نموذج 2B هنا"], ["The small model on this computer, when Haiku cannot answer.", "النموذج الصغير على هذا الجهاز حين لا يجيب Haiku."], "ondevice/actions.ts localCall", "The first layer reads it", { model: "first" }),
    node("reader:split", ["Split into steps", "تقسيم إلى خطوات"], ["Several jobs in one message: you see the steps before anything opens.", "عدة أعمال في رسالة: ترى الخطوات قبل فتح أي شيء."], "gabriel/actions.ts gabrielPlan", "Split into steps opens"),
    node("reader:brief", ["Brief", "الموجز"], ["Turns few or vague words into a clear task, with your words inside.", "يجعل الكلمات القليلة مهمة واضحة، وكلماتك داخلها."], "gate/prepare.rs loose_refine", "Few or unclear words get a brief", { model: "brief" }),
  ]),
]
