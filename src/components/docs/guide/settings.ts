// docs/guide/settings — the Settings folder: General, Model, Agents, Config, Health, Engine, Jobs and Setup. Written from settings/, brain/, launchers/, config/, update/, engine/, jobs/ and readiness/.
import type { Page } from "../config.ts"
import { B, C, S, T } from "../stations/helpers.ts"

const SETTINGS_PAGE: Page = {
  id: "settings",
  title: T("Settings", "الإعدادات"),
  lead: T("Settings tunes this computer, your agents and the engine. In the app it opens on Setup.", "الإعدادات تضبط هذا الجهاز ووكلاءك والمحرك. وفي التطبيق تفتح على الإعداد."),
  blocks: [
    {
      head: T("The eight pages", "الصفحات الثماني"),
      cards: [
        C("settings-general", "User", "Language, your name, where chat sends.", "اللغة واسمك ووجهة المحادثة."),
        C("settings-model", "Sparkles", "Which model answers.", "أي نموذج يجيب."),
        C("settings-agents", "terminal", "One-letter commands in your terminal.", "أوامر الحرف الواحد في طرفيتك."),
        C("settings-config", "SlidersHorizontal", "Personal settings and team secrets.", "الإعدادات الشخصية وأسرار الفريق."),
        C("health", "HeartPulse", "App updates and the health check.", "تحديثات التطبيق وفحص الصحة."),
        C("settings-engine", "Cpu", "The engine's version and state.", "إصدار المحرك وحالته."),
        C("settings-jobs", "clock", "Every scheduled job and its log.", "كل مهمة مجدولة وسجلها."),
        C("settings-setup", "ListChecks", "Is this computer ready, and what is left.", "هل هذا الجهاز جاهز، وما الباقي."),
      ],
    },
  ],
}

const GENERAL_PAGE: Page = {
  id: "settings-general",
  parent: "settings",
  title: T("General", "عام"),
  lead: T("The settings about you: language, name, where chat sends, and the department you work in.", "الإعدادات التي تخصّك: اللغة والاسم ووجهة المحادثة والقسم الذي تعمل فيه."),
  blocks: [
    {
      head: T("Make it yours", "اجعله لك"),
      flow: [
        S("start", "You open Settings, then General", "تفتح الإعدادات ثم عام"),
        S("step", "Pick the language and save your name", "اختر اللغة واحفظ اسمك"),
        S("step", "Choose where the home chat sends", "اختر وجهة محادثة الشاشة الرئيسية"),
        S("ask", "Does your machine ID allow several departments?", "هل يسمح معرّف جهازك بعدة أقسام؟", undefined, undefined, [
          B("no", "لا", [S("end", "Yours is only shown", "يُعرض قسمك فقط")]),
          B("yes", "نعم", [S("end", "Pick the one you work in", "اختر القسم الذي تعمل فيه")]),
        ]),
      ],
    },
    {
      head: T("What you do", "ما تفعله"),
      items: [
        T("Language: switch between English and Arabic. The app opens in your choice next time.", "اللغة: بدّل بين الإنجليزية والعربية. ويفتح التطبيق بخيارك في المرة القادمة."),
        T("Your name: type it and press Save.", "الاسم: اكتبه واضغط «حفظ»."),
        T("Send to: choose where the home chat sends, to Kun, a code agent or a chat model.", "أرسل إلى: اختر وجهة محادثة الشاشة الرئيسية: كُن أو وكيل برمجة أو نموذج محادثة."),
        T("Quick read of my first message: Haiku, This computer, Both or Off.", "قراءة سريعة لرسالتي الأولى: Haiku أو هذا الجهاز أو الاثنان أو إيقاف."),
        T("Department: pick one if your machine ID allows several. With one, it is only shown.", "القسم: اختر قسماً إن كان معرّف جهازك يسمح بعدة أقسام. ومع قسم واحد يُعرض فقط."),
      ],
    },
    {
      head: T("Server mode", "وضع الخادم"),
      items: [
        T("Server mode keeps this computer working with the screen dark. Choose the minutes before it goes dark.", "وضع الخادم يُبقي هذا الحاسوب يعمل والشاشة مظلمة. اختر الدقائق قبل أن تُظلم."),
        T("Take tasks while the screen is dark lets tasks addressed to this computer run by themselves.", "«استلام المهام والشاشة مظلمة» يتيح للمهام الموجّهة إلى هذا الحاسوب أن تعمل من تلقاء نفسها."),
      ],
    },
    {
      head: T("Good to know", "جيد أن تعرف"),
      items: [
        T("Outside the app only Language is available.", "خارج التطبيق تتوفر «اللغة» فقط."),
        T("Server mode asks for the system's password. It is missing on computers that do not support it yet.", "وضع الخادم يطلب كلمة مرور النظام. وهو غير متاح على الحواسيب التي لا تدعمه بعد."),
      ],
    },
  ],
}

const MODEL_PAGE: Page = {
  id: "settings-model",
  parent: "settings",
  title: T("Model", "النموذج"),
  lead: T("Choose which model runs your agent. Claude on your own sign-in is the default.", "اختر أي نموذج يشغّل وكيلك. كلود بحسابك هو الافتراضي."),
  blocks: [
    {
      head: T("Change who answers", "غيّر من يجيب"),
      flow: [
        S("start", "You open Model and find a route", "تفتح النموذج وتجد مساراً"),
        S("ask", "Does the route need a program or a key?", "هل يحتاج المسار إلى برنامج أو مفتاح؟", undefined, undefined, [
          B("yes", "نعم", [S("step", "Press Install, or paste the key and save it", "اضغط «ثبّت»، أو الصق المفتاح واحفظه")]),
          B("no", "لا", [S("step", "It is ready to use", "هو جاهز للاستخدام")]),
        ]),
        S("step", "Press Use this", "اضغط «استخدم هذا»"),
        S("end", "The route says In use", "يقول المسار «قيد الاستخدام»"),
      ],
    },
    {
      head: T("What you do", "ما تفعله"),
      items: [
        T("Press Use this on a route: Claude, NVIDIA free, OpenRouter free or OmniRoute. The one in use says In use.", "اضغط «استخدم هذا» على مسار: كلود أو NVIDIA مجاني أو OpenRouter مجاني أو OmniRoute. والمسار المستخدم يقول «قيد الاستخدام»."),
        T("A free route may need Install, or a key: paste it and press Save key. The page links to where you get one.", "قد يحتاج المسار المجاني إلى «ثبّت» أو إلى مفتاح: الصقه واضغط «احفظ المفتاح». وتربطك الصفحة بمكان الحصول عليه."),
        T("Model policy: Automatic, Always Opus 5.5 or Always Sonnet 5.5.", "سياسة النموذج: تلقائي أو Opus 5.5 دائماً أو Sonnet 5.5 دائماً."),
        T("Fallback is what a run does when Claude is unavailable: Automatic, Ask me or Off.", "البديل هو ما يفعله التشغيل حين لا يتوفر Claude: تلقائي أو اسألني أو إيقاف."),
      ],
    },
    {
      head: T("Good to know", "جيد أن تعرف"),
      items: [
        T("A free provider can read what a run sends. Keep client code on Claude.", "المزوّد المجاني يستطيع قراءة ما يرسله التشغيل. أبقِ شيفرة العملاء على كلود."),
        T("Providers lists every free source. Model shows only inside the app.", "«المزوّدون» تعرض كل مصدر مجاني. وصفحة النموذج تظهر داخل التطبيق فقط."),
      ],
    },
  ],
}

const AGENTS_PAGE: Page = {
  id: "settings-agents",
  parent: "settings",
  title: T("Agents", "الوكلاء"),
  lead: T("The one-letter commands that start your agents in the terminal, each with its own switch.", "أوامر الحرف الواحد التي تشغّل وكلاءك في الطرفية، ولكل منها مفتاحه."),
  blocks: [
    {
      head: T("What you do", "ما تفعله"),
      flow: [
        S("start", "You open Agents and find the agent's row", "تفتح الوكلاء وتجد صف الوكيل"),
        S("ask", "Is the agent installed?", "هل الوكيل مثبّت؟", undefined, undefined, [
          B("no", "لا", [S("step", "Press Install", "اضغط «ثبّت»")]),
          B("yes", "نعم", [S("step", "Use the switch to turn its letter on or off", "استخدم المفتاح لتشغيل حرفه أو إيقافه")]),
        ]),
        S("end", "Open a new terminal for the change to apply", "افتح طرفية جديدة لتسري التغييرات"),
      ],
    },
    {
      head: T("Good to know", "جيد أن تعرف"),
      items: [
        T("Each row says whether the agent runs without permission prompts or asks before it acts.", "يقول كل صف هل يعمل الوكيل دون أسئلة أذونات أم يسأل قبل أن ينفّذ."),
        T("It shows only inside the app, and needs kun's launcher list on this computer.", "تظهر داخل التطبيق فقط، وتحتاج قائمة أوامر kun على هذا الجهاز."),
      ],
    },
  ],
}

const CONFIG_PAGE: Page = {
  id: "settings-config",
  parent: "settings",
  title: T("Config", "التهيئة"),
  lead: T("Edit your department, notifications line, personal settings and team secrets, with a backup first.", "عدّل قسمك وسطر الإشعارات وإعداداتك الشخصية وأسرار الفريق، مع نسخة احتياطية أولاً."),
  blocks: [
    {
      head: T("What happens to a change", "ماذا يحدث للتغيير"),
      flow: [
        S("start", "You change a setting", "تغيّر إعداداً"),
        S("step", "A backup is made first", "تُؤخذ نسخة احتياطية أولاً"),
        S("step", "The change is written and the health check runs", "يُكتب التغيير ويعمل فحص الصحة"),
        S("ask", "Is the check still fine?", "هل الفحص ما زال سليماً؟", undefined, undefined, [
          B("no", "لا", [S("fail", "The old content is put back", "يُعاد المحتوى القديم")]),
          B("yes", "نعم", [S("end", "The change stays", "يبقى التغيير")]),
        ]),
      ],
    },
    {
      head: T("What you do", "ما تفعله"),
      items: [
        T("Department: pick it from the list.", "القسم: اخترْه من القائمة."),
        T("Notifications line: edit the line and press Save.", "سطر الإشعارات: عدّل السطر واضغط «حفظ»."),
        T("Personal settings: change or remove a key, or add one. Only model, voice and keys kun does not manage.", "إعدادات شخصية: غيّر مفتاحاً أو أزله أو أضف مفتاحاً. النموذج والصوت والمفاتيح التي لا يديرها kun فقط."),
        T("Team secrets: paste a Gist id and press Load secrets from Gist. It runs in the Terminal tab.", "أسرار الفريق: الصق معرّف Gist واضغط «حمّل الأسرار من Gist». ويعمل في تبويب الطرفية."),
      ],
    },
    {
      head: T("Good to know", "جيد أن تعرف"),
      items: [
        T("Secret values are never shown. It shows only inside the app.", "لا تُعرض قيم الأسرار أبداً. وتظهر الصفحة داخل التطبيق فقط."),
      ],
    },
  ],
}

// The old "four buttons" text described Setup, not this page: it moved to settings-setup.
const HEALTH_PAGE: Page = {
  id: "health",
  parent: "settings",
  title: T("Health", "الصحة"),
  lead: T("Update the app, and run the health check of the machine.", "حدّث التطبيق، وشغّل فحص صحة الجهاز."),
  blocks: [
    {
      head: T("Update the app", "حدّث التطبيق"),
      flow: [
        S("start", "You open Health", "تفتح الصحة"),
        S("ask", "Is a newer version ready?", "هل يوجد إصدار أحدث؟", undefined, undefined, [
          B("no", "لا", [S("end", "The page says Up to date", "تقول الصفحة «محدَّث»")]),
          B("yes", "نعم", [S("step", "Press Install and restart", "اضغط «ثبّت وأعد التشغيل»")]),
        ]),
        S("end", "The app opens again in the new version", "يفتح التطبيق من جديد بالإصدار الجديد"),
      ],
    },
    {
      head: T("What you do", "ما تفعله"),
      items: [
        T("Check for updates asks again.", "«ابحث عن تحديثات» يسأل من جديد."),
        T("Health: press Check now. Each line is a check, marked passed, failed or a warning.", "الصحة: اضغط «افحص الآن». كل سطر فحص، معلَّم بالنجاح أو الفشل أو التحذير."),
      ],
    },
    {
      head: T("Good to know", "جيد أن تعرف"),
      items: [
        T("The page is titled Health & updates and shows only inside the app.", "عنوان الصفحة «الصحة والتحديثات» وتظهر داخل التطبيق فقط."),
        T("To install what is missing and fix this computer, use Setup.", "لتثبيت الناقص وإصلاح هذا الجهاز استخدم الإعداد."),
      ],
    },
  ],
}

const ENGINE_PAGE: Page = {
  id: "settings-engine",
  parent: "settings",
  title: T("Engine", "المحرك"),
  lead: T("The engine's version, its update and its health, for profiles that allow the engine.", "إصدار المحرك وتحديثه وصحته، للملفات التي تسمح بالمحرك."),
  blocks: [
    {
      head: T("Update the engine", "حدّث المحرك"),
      flow: [
        S("start", "You press Check", "تضغط «تحقق»"),
        S("ask", "Is the engine behind?", "هل المحرك متأخر؟", undefined, undefined, [
          B("no", "لا", [S("end", "It says Up to date, and Update stays off", "يقول «محدّث»، ويبقى «حدّث» مطفأً")]),
          B("yes", "نعم", [S("step", "Press Update", "اضغط «حدّث»")]),
        ]),
        S("end", "The engine is at the latest version", "المحرك على أحدث إصدار"),
      ],
    },
    {
      head: T("What you do", "ما تفعله"),
      items: [
        T("Version & update: see the version, and whether it is Up to date or behind. Check looks again.", "الإصدار والتحديث: شاهد الإصدار، وهل هو محدّث أو متأخر. «تحقق» يفحص من جديد."),
        T("Update is on only when the engine is behind. It never forces a change.", "«حدّث» يعمل فقط حين يكون المحرك متأخراً. ولا يفرض أي تغيير بالقوة."),
        T("Health: press Run check to see Healthy or Issues. Live state shows the engine's state file.", "الصحة: اضغط «شغّل الفحص» لترى «سليم» أو «به مشاكل». وتعرض «الحالة الحيّة» ملف حالة المحرك."),
      ],
    },
    {
      head: T("Good to know", "جيد أن تعرف"),
      items: [T("Engine shows only inside the app, and only when your profile allows the engine.", "يظهر المحرك داخل التطبيق فقط، وحين يسمح ملفك بالمحرك فقط.")],
    },
  ],
}

const JOBS_PAGE: Page = {
  id: "settings-jobs",
  parent: "settings",
  title: T("Jobs", "المهام المجدولة"),
  lead: T("Every scheduled job in one list, worst first, grouped by where it runs.", "كل مهمة مجدولة في قائمة واحدة، الأسوأ أولاً، مجمّعة بحسب مكان تشغيلها."),
  blocks: [
    {
      head: T("When a job is red", "حين تتعطل مهمة"),
      flow: [
        S("start", "The worst job is at the top", "أسوأ مهمة في الأعلى"),
        S("step", "Press it to see its last good run and its log", "اضغطها لترى آخر نجاح لها وسجلها"),
        S("ask", "Does it run on Cloudflare?", "هل تعمل على كلاود فلير؟", undefined, undefined, [
          B("yes", "نعم", [S("end", "You can only watch it here", "يمكنك مراقبتها فقط من هنا")]),
          B("no", "لا", [S("end", "Run it now, pause it or open its issue", "شغّلها الآن أو أوقفها أو افتح بلاغها")]),
        ]),
      ],
    },
    {
      head: T("What you do", "ما تفعله"),
      items: [
        T("Read the groups: On this Mac, Hermes, GitHub and Cloudflare. Each job shows Healthy, Warning, Stale, Running or Unknown.", "اقرأ المجموعات: على الجهاز وهيرمس وغيت هب وكلاود فلير. وتعرض كل مهمة «سليمة» أو «تحذير» أو «متأخرة» أو «تعمل الآن» أو «غير معروفة»."),
        T("Press a job to see its purpose, schedule, next run, last good run and log.", "اضغط مهمة لترى غرضها وجدولها وتشغيلها القادم وآخر نجاح وسجلها."),
        T("Run now starts it. Pause asks first, and Resume starts it again. Open the issue shows why a job is red.", "«شغّل الآن» يبدؤها. و«أوقف» يسأل أولاً، و«استأنف» يعيدها. و«افتح البلاغ» يبيّن لماذا المهمة متعطّلة."),
      ],
    },
    {
      head: T("Good to know", "جيد أن تعرف"),
      items: [
        T("Cloudflare jobs are watch only: you see them here, you do not operate them.", "مهام كلاود فلير للمراقبة فقط: تراها هنا ولا تديرها."),
        T("Jobs shows only inside the app, and only when your profile allows the engine.", "تظهر المهام المجدولة داخل التطبيق فقط، وحين يسمح ملفك بالمحرك فقط."),
      ],
    },
  ],
}

const SETUP_PAGE: Page = {
  id: "settings-setup",
  parent: "settings",
  title: T("Setup", "الإعداد"),
  lead: T("Setup says how ready this computer is, and fixes what it safely can.", "الإعداد يقول مدى جاهزية هذا الجهاز، ويصلح ما يستطيعه بأمان."),
  blocks: [
    {
      head: T("Fix everything", "أصلح كل شيء"),
      flow: [
        S("start", "Press Fix everything", "اضغط «أصلح كل شيء»"),
        S("step", "It installs what is missing", "يثبّت ما ينقص"),
        S("step", "The doctor fixes the rest", "الطبيب يصلح الباقي"),
        S("step", "An agent fixes what is left", "وكيل يصلح ما تبقّى"),
        S("ask", "Is anything left that only you can do?", "هل بقي ما لا يفعله غيرك؟", undefined, undefined, [
          B("yes", "نعم", [S("end", "It shows under Your turn, one step at a time", "يظهر تحت «دورك»، خطوة بعد خطوة")]),
          B("no", "لا", [S("end", "The page says This computer is ready", "تقول الصفحة «هذا الجهاز جاهز»")]),
        ]),
      ],
    },
    {
      head: T("What you do", "ما تفعله"),
      items: [
        T("Check reads every step. Update brings the tools and the engine to the latest. Cancel stops a run.", "«افحص» يقرأ كل خطوة. و«حدّث» يرفع الأدوات والمحرك إلى الأحدث. و«إلغاء» يوقف التشغيل."),
        T("The doctor card counts missing steps as core or extra. Tasks stay locked until the core steps pass.", "تعدّ بطاقة الطبيب الخطوات الناقصة أساسية أو إضافية. وتبقى المهام مقفلة حتى تنجح الخطوات الأساسية."),
        T("Press a stage, then a step. A step's button says Install, Sign in, Open or I've done this.", "اضغط مرحلة ثم خطوة. ويقول زر الخطوة «ثبّت» أو «سجّل الدخول» أو «افتح» أو «أنجزت ذلك»."),
      ],
    },
    {
      head: T("Good to know", "جيد أن تعرف"),
      items: [
        T("Apps are not listed here. They live in Plugins, and repos live in Root.", "التطبيقات لا تُعرض هنا. فهي في الإضافات، والمستودعات في الجذر."),
        T("On a computer with no kun yet, the page offers Set up this computer instead.", "على جهاز لا يحمل kun بعد تعرض الصفحة «جهّز هذا الجهاز» بدلاً من ذلك."),
      ],
    },
  ],
}

export const SETTINGS: Page[] = [SETTINGS_PAGE, GENERAL_PAGE, MODEL_PAGE, AGENTS_PAGE, CONFIG_PAGE, HEALTH_PAGE, ENGINE_PAGE, JOBS_PAGE, SETUP_PAGE]
