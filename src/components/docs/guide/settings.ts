// docs/guide/settings — the Settings folder: General, Model, Agents, Config, Health, Engine, Jobs and Setup. Written from settings/, model/, agents/, config/, health/, engine/, jobs/ and setup/.
import type { Page } from "../config.ts"
import { B, C, S, T } from "../stations/helpers.ts"
import { ENGINE_PAGE, HEALTH_PAGE, JOBS_PAGE, SETUP_PAGE } from "./settings-health-setup.ts"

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
      head: T("The free sources", "المصادر المجانية"),
      cards: [C("token-pool", "Coins", "The token pool: its sources, caps and use", "مجمّع الرموز: مصادره وسقوفه واستخدامه")],
    },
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

export const SETTINGS: Page[] = [SETTINGS_PAGE, GENERAL_PAGE, MODEL_PAGE, AGENTS_PAGE, CONFIG_PAGE, HEALTH_PAGE, ENGINE_PAGE, JOBS_PAGE, SETUP_PAGE]
