// chat — every string the chat commands show, ar + en (the style of config.ts). `{x}` marks a value filled in by `fill`.
// Model ids are never left bare in a sentence: `isolate` (command-pure.ts) wraps them so Arabic text cannot flip them.
import type { Copy } from "./config.ts"

export const command = {
  // The menu
  slashCommands: { en: "Commands", ar: "أوامر" },
  slashArguments: { en: "", ar: "" },
  slashLabel: { en: "Commands, formulas and skills", ar: "الأوامر والصيغ والمهارات" },

  // One line each, in the menu and in /help
  descModel: { en: "Choose the model (and the agent that runs it)", ar: "اختر النموذج (والوكيل الذي يشغّله)" },
  descEffort: { en: "Choose how hard the model thinks", ar: "اختر مستوى تفكير النموذج" },
  descAgent: { en: "Choose who runs the next messages", ar: "اختر من ينفّذ الرسائل التالية" },
  descAsk: { en: "Ask another agent or chat model once, keep this chat as it is", ar: "اسأل وكيلاً أو نموذجاً آخر مرة واحدة دون تغيير هذه المحادثة" },
  descVideo: { en: "Open the Video department and its film strip", ar: "افتح قسم الفيديو وشريط الأفلام" },
  descBlender: { en: "Give Blender a brief (Claude drives it)", ar: "أعطِ Blender موجزاً (يقوده Claude)" },
  descFilmcraft: { en: "Give FilmCraft a brief (Claude drives it)", ar: "أعطِ FilmCraft موجزاً (يقوده Claude)" },
  descStatus: { en: "Which agents, models and tools are ready", ar: "أي الوكلاء والنماذج والأدوات جاهزة" },
  descNew: { en: "Start a new chat", ar: "ابدأ محادثة جديدة" },
  descHelp: { en: "List the commands", ar: "اعرض الأوامر" },

  // Argument rows
  autoModel: { en: "Back to automatic", ar: "العودة إلى التلقائي" },
  autoHint: { en: "Settings decide", ar: "تقرّره الإعدادات" },
  laneHint: { en: "Same agent, keeps its model", ar: "الوكيل نفسه ويحتفظ بنموذجه" },
  seatHint: { en: "Chat model", ar: "نموذج محادثة" },
  noModels: { en: "Type a model name", ar: "اكتب اسم النموذج" },

  // Replies
  helpHead: { en: "Commands start the message. Anything else that starts with a slash is sent as before.", ar: "الأوامر تبدأ بها الرسالة. وأي كلمة أخرى تبدأ بشرطة مائلة تُرسل كما كانت." },
  usage: { en: "Use: {usage}", ar: "الاستخدام: {usage}" },
  nowOn: { en: "Now: {name}, model {model}, effort {effort}.", ar: "الآن: {name}، النموذج {model}، الجهد {effort}." },
  auto: { en: "automatic", ar: "تلقائي" },
  modelsHead: { en: "Models", ar: "النماذج" },
  moreModels: { en: "and {n} more", ar: "و{n} أخرى" },
  typedModel: { en: "any name you type", ar: "أي اسم تكتبه" },
  notLoaded: { en: "models not read yet", ar: "لم تُقرأ النماذج بعد" },
  setModel: { en: "Set: {name}, model {model}. It stays until you change it.", ar: "تم: {name}، النموذج {model}. يبقى حتى تغيّره." },
  setLane: { en: "Set: {name}. It keeps its own model.", ar: "تم: {name}. يحتفظ بنموذجه." },
  clearedModel: { en: "Back to automatic: {name} uses the model the Settings choose.", ar: "عاد التلقائي: {name} يستخدم النموذج الذي تحدده الإعدادات." },
  ambiguous: { en: "More than one match for “{q}”. Nothing changed. Pick one:", ar: "أكثر من نتيجة لـ «{q}». لم يتغيّر شيء. اختر واحداً:" },
  unknown: { en: "No model called “{q}”. Nothing changed. Choose from:", ar: "لا نموذج باسم «{q}». لم يتغيّر شيء. اختر من:" },
  fable: { en: "That model is not available here. Nothing changed.", ar: "هذا النموذج غير متاح هنا. لم يتغيّر شيء." },
  badName: { en: "That is not a model name I can pass on. Nothing changed.", ar: "هذا ليس اسم نموذج يمكن تمريره. لم يتغيّر شيء." },
  lockedDriver: { en: "This will not apply for now: your profile fixes the agent, so the pick is saved but not used.", ar: "لن يُطبَّق الآن: ملفك يثبّت الوكيل، فالاختيار محفوظ لكنه غير مستخدم." },
  freeRoute: { en: "This will not apply for now: the free route {route} is running your messages, so the pick is saved but not used.", ar: "لن يُطبَّق الآن: المسار المجاني {route} ينفّذ رسائلك، فالاختيار محفوظ لكنه غير مستخدم." },
  pinned: { en: "Settings pin {model}; your pick wins over it.", ar: "الإعدادات تثبّت {model}؛ واختيارك يتقدّم عليه." },
  effortNone: { en: "{name} has no effort setting.", ar: "{name} ليس له إعداد للجهد." },
  effortHead: { en: "Effort levels", ar: "مستويات الجهد" },
  setEffort: { en: "Set: {name}, effort {effort}. It stays until you change it.", ar: "تم: {name}، الجهد {effort}. يبقى حتى تغيّره." },
  clearedEffort: { en: "Back to automatic: {name} uses its own effort.", ar: "عاد التلقائي: {name} يستخدم جهده الافتراضي." },
  unknownEffort: { en: "No effort level called “{q}”. Nothing changed. Choose from:", ar: "لا مستوى جهد باسم «{q}». لم يتغيّر شيء. اختر من:" },
  agentHead: { en: "Who runs your messages", ar: "من ينفّذ رسائلك" },
  agentSet: { en: "Set: {name}.", ar: "تم: {name}." },
  agentUnknown: { en: "No agent or chat model called “{q}”. Nothing changed. Choose from:", ar: "لا وكيل أو نموذج باسم «{q}». لم يتغيّر شيء. اختر من:" },
  askUsage: { en: "/ask <agent or chat model> <question>", ar: "/ask <وكيل أو نموذج> <السؤال>" },
  askUnknown: { en: "I do not know “{q}” as an agent or chat model here. Choose from:", ar: "لا أعرف «{q}» كوكيل أو نموذج هنا. اختر من:" },
  askNoPrompt: { en: "Ask {name} what? Write the question after the name.", ar: "ماذا تسأل {name}؟ اكتب السؤال بعد الاسم." },
  askRunning: { en: "Asking {name}…", ar: "نسأل {name}…" },
  askFrom: { en: "{name} answered. It goes along with your next message as data, once.", ar: "أجاب {name}. يرافق رسالتك التالية كبيانات، مرة واحدة." },
  askFailed: { en: "{name} did not answer.", ar: "لم يجب {name}." },
  videoOpened: { en: "Video department is open, with its film strip.", ar: "قسم الفيديو مفتوح مع شريط الأفلام." },
  videoGone: { en: "The Video department is not available on this profile.", ar: "قسم الفيديو غير متاح في هذا الملف." },
  toolHelpBlender: { en: "Blender builds scenes and renders from code. Write what you want after the command, for example: /blender a slow flythrough of a small school courtyard.", ar: "يبني Blender المشاهد ويصيّرها بالشيفرة. اكتب ما تريد بعد الأمر، مثلاً: /blender تحليق بطيء فوق فناء مدرسة صغيرة." },
  toolHelpFilmcraft: { en: "FilmCraft edits video on a timeline. Write what you want after the command, for example: /filmcraft cut the pauses from my last recording.", ar: "يحرّر FilmCraft الفيديو على خط زمني. اكتب ما تريد بعد الأمر، مثلاً: /filmcraft احذف الفواصل من آخر تسجيل." },
  toolBusy: { en: "A run is going. Wait for it, then send the command again.", ar: "هناك تشغيل جارٍ. انتظره ثم أرسل الأمر مرة أخرى." },
  statusHead: { en: "Status", ar: "الحالة" },
  statusNow: { en: "Now", ar: "الآن" },
  statusAgents: { en: "Agents", ar: "الوكلاء" },
  statusSeats: { en: "Chat models", ar: "نماذج المحادثة" },
  statusTools: { en: "Tools", ar: "الأدوات" },
  installed: { en: "installed", ar: "مثبّت" },
  missing: { en: "not installed", ar: "غير مثبّت" },
  listed: { en: "listed", ar: "مدرج" },
  noSeats: { en: "none listed on this computer", ar: "لا شيء مدرج على هذا الجهاز" },
  readFailed: { en: "could not be read", ar: "تعذّرت القراءة" },
  statusLocked: { en: "Profile fixes the agent", ar: "الملف يثبّت الوكيل" },
  statusFree: { en: "Free route active: {route}", ar: "مسار مجاني فعّال: {route}" },
  statusPinned: { en: "Settings pin the model: {model}", ar: "الإعدادات تثبّت النموذج: {model}" },
} satisfies Record<string, Copy>

/** Fills `{x}` in a string. */
export const fill = (s: string, vars: Record<string, string | number>): string => s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ""))
