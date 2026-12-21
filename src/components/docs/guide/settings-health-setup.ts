// docs/guide/settings-health-setup — the Health, Engine, Jobs and Setup pages of the Settings folder. Written from health/, engine/, jobs/ and setup/.
import type { Page } from "../config.ts"
import { B, S, T } from "../stations/helpers.ts"

// The old "four buttons" text described Setup, not this page: it moved to settings-setup.
export const HEALTH_PAGE: Page = {
  id: "health",
  parent: "settings",
  title: T("Health", "الصحة"),
  lead: T("See the app's version, and run the health check of the machine.", "اعرف إصدار التطبيق، وشغّل فحص صحة الجهاز."),
  blocks: [
    {
      head: T("How the app updates", "كيف يتحدّث التطبيق"),
      flow: [
        S("start", "A new version comes out", "يصدر إصدار جديد"),
        S("step", "Kun downloads it by itself", "ينزّله كن وحده"),
        S("ask", "Are you working?", "هل تعمل الآن؟", undefined, undefined, [
          B("yes", "نعم", [S("step", "Kun waits until you step away", "ينتظر كن حتى تبتعد")]),
          B("no", "لا", [S("step", "Kun installs it", "يثبّته كن")]),
        ]),
        S("end", "Kun is back on the same page, in the new version", "يعود كن إلى الصفحة نفسها بالإصدار الجديد"),
      ],
    },
    {
      head: T("What you do", "ما تفعله"),
      items: [
        T("For updates: nothing. Try again shows only when one failed.", "للتحديثات: لا شيء. يظهر «حاول مجددًا» فقط عند فشل تحديث."),
        T("Health: press Check now. Each line is a check, marked passed, failed or a warning.", "الصحة: اضغط «افحص الآن». كل سطر فحص، معلَّم بالنجاح أو الفشل أو التحذير."),
      ],
    },
    {
      head: T("Good to know", "جيد أن تعرف"),
      items: [
        T("The page is titled Health & updates and shows only inside the app.", "عنوان الصفحة «الصحة والتحديثات» وتظهر داخل التطبيق فقط."),
        T("An open terminal, a call, a running agent or an unsent message holds an update off.", "الطرفية المفتوحة أو المكالمة أو وكيل يعمل أو رسالة لم تُرسل تؤجّل التحديث."),
        T("To install what is missing and fix this computer, use Setup.", "لتثبيت الناقص وإصلاح هذا الجهاز استخدم الإعداد."),
      ],
    },
  ],
}

export const ENGINE_PAGE: Page = {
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

export const JOBS_PAGE: Page = {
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

export const SETUP_PAGE: Page = {
  id: "settings-setup",
  parent: "settings",
  title: T("Setup", "الإعداد"),
  lead: T("Setup says how ready this computer is, and fixes what it safely can.", "الإعداد يقول مدى جاهزية هذا الجهاز، ويصلح ما يستطيعه بأمان."),
  blocks: [
    {
      head: T("Fix everything", "أصلح كل شيء"),
      flow: [
        S("start", "Press Fix everything", "اضغط «أصلح كل شيء»"),
        S("step", "A chat opens and shows each fix as it happens", "تُفتح محادثة تعرض كل إصلاح أثناء حدوثه"),
        S("step", "It installs what is missing", "يثبّت ما ينقص"),
        S("step", "The doctor fixes the rest", "الطبيب يصلح الباقي"),
        S("step", "An agent fixes what is left", "وكيل يصلح ما تبقّى"),
        S("ask", "Is anything left that only you can do?", "هل بقي ما لا يفعله غيرك؟", undefined, undefined, [
          B("yes", "نعم", [S("end", "It shows under Your turn in that chat, one step at a time, with its pages inside Kun", "يظهر تحت «دورك» في المحادثة، خطوة بعد خطوة، وصفحاته داخل كن")]),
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
