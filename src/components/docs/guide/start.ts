// docs/guide/start: the Start folder: what Machine is, and what a person does on the first day.
// Written from README.md, install/, readiness/overview.tsx, network/rust.rs (self-registration), machines/ and menu/banner.tsx.
import type { Page } from "../config.ts"
import { B, C, S, T } from "../stations/helpers.ts"

const START_PAGE: Page = {
  id: "start",
  title: T("Start", "ابدأ"),
  lead: T("What Machine is, and what to do the first time you open it.", "ما هي الآلة، وماذا تفعل أول مرة تفتحها."),
  blocks: [
    {
      head: T("Inside Start", "داخل ابدأ"),
      cards: [
        C("machine", "Cpu", "What the app is made of, and how to work on it.", "مم يتكوّن التطبيق، وكيف تعمل عليه."),
        C("start-first-day", "Compass", "From the first launch to your first issue.", "من أول تشغيل إلى أول مهمة."),
      ],
    },
  ],
}

const MACHINE_PAGE: Page = {
  id: "machine",
  parent: "start",
  title: T("Machine", "الآلة"),
  heading: T("One desktop runs the whole company", "سطح مكتب واحد يدير الشركة كلها"),
  lead: T(
    "Machine is the app every databayt teammate opens to work: one chat to every agent, one gate in front of every request, and Kun's knowledge behind every answer.",
    "الآلة هي التطبيق الذي يفتحه كل فرد في databayt ليعمل: محادثة واحدة إلى كل وكيل، وبوابة واحدة أمام كل طلب، ومعرفة كن خلف كل إجابة.",
  ),
  blocks: [
    {
      head: T("Work on it", "اعمل عليه"),
      flow: [
        S("start", "You want to change Machine", "تريد تغيير الآلة"),
        S("step", "Start from an issue on databayt/machine", "ابدأ من قضية في databayt/machine"),
        S("step", "pnpm tauri dev opens the app with live reload on port 3000", "pnpm tauri dev يفتح التطبيق مع إعادة التحميل الحي على المنفذ 3000"),
        S("step", "Run pnpm test and pnpm typecheck, and cargo test inside machine/", "شغّل pnpm test وpnpm typecheck، وcargo test داخل machine/"),
        S("end", "Push the change to main", "ادفع التغيير إلى main"),
      ],
    },
    {
      head: T("What is inside", "ما بداخله"),
      items: [
        T("src/: the interface, a static Next.js export bundled into the app. No server, no remote origin.", "src/: الواجهة، تصدير ثابت من Next.js مدمج في التطبيق. بلا خادم وبلا مصدر بعيد."),
        T("src/components/<feature>/: one folder per screen. Its Rust, actions, pure logic and tests sit side by side.", "src/components/<feature>/: مجلد لكل شاشة. فيه Rust والإجراءات والمنطق الصافي والاختبارات جنباً إلى جنب."),
        T("machine/: the Tauri 2 shell in Rust. It keeps the secrets, runs the agents and enforces the limits.", "machine/: غلاف Tauri 2 بلغة Rust. يحفظ الأسرار ويشغّل الوكلاء ويفرض الحدود."),
        T("Kun is read, never copied: departments, formulas, skills and profiles come from the kun checkout on disk.", "كن يُقرأ ولا يُنسخ: الأقسام والصيغ والمهارات والملفات الشخصية تأتي من نسخة kun على القرص."),
      ],
    },
    {
      head: T("Good to know", "جيد أن تعرف"),
      items: [
        T("pnpm dev alone shows the interface in a browser, which only says to open it in the app.", "pnpm dev وحده يعرض الواجهة في المتصفح، وهي تطلب فتحها في التطبيق فقط."),
      ],
    },
  ],
}

const FIRST_DAY_PAGE: Page = {
  id: "start-first-day",
  parent: "start",
  title: T("First day", "اليوم الأول"),
  lead: T("Open the app once, let it set up this computer, and take your first issue.", "افتح التطبيق مرة، ودعه يجهّز هذا الحاسوب، ثم خذ أول مهمة."),
  blocks: [
    {
      head: T("From launch to your first issue", "من التشغيل إلى أول مهمة"),
      flow: [
        S("start", "You open the app", "تفتح التطبيق"),
        S("ask", "Is kun already on this computer?", "هل كن موجود على هذا الحاسوب؟", undefined, undefined, [
          B("no", "لا", [S("step", "Install opens. You type your computer password", "يفتح التثبيت. تكتب كلمة مرور جهازك")]),
          B("yes", "نعم", [S("step", "Settings opens if the check is red. Otherwise the chat", "تفتح الإعدادات إن كان الفحص أحمر، وإلا المحادثة")]),
        ]),
        S("step", "Open Settings and press Fix everything until the computer is ready", "افتح الإعدادات واضغط «أصلح كل شيء» حتى يصير الجهاز جاهزاً"),
        S("step", "Open Registry and find your computer in the list", "افتح السجل وابحث عن حاسوبك في القائمة"),
        S("end", "Open Issues and press Take on the issue you want", "افتح المهام واضغط «خذها» على المهمة التي تريدها"),
      ],
    },
    {
      head: T("What to do", "ما تفعله"),
      items: [
        T("Install asks one question: which AI you use (ChatGPT, Claude, Gemini, or none). Kun types the GitHub code for you.", "يسألك التثبيت سؤالاً واحداً: أي ذكاء اصطناعي تستخدم (ChatGPT أو Claude أو Gemini أو لا شيء). ويكتب كن رمز GitHub عنك."),
        T("Settings shows how ready this computer is. Check reads every step, and Update brings the tools to the latest.", "تعرض الإعدادات مدى جاهزية هذا الحاسوب. «افحص» يقرأ كل خطوة، و«حدّث» يرفع الأدوات إلى الأحدث."),
        T("Settings, then Health, shows app updates and a Check now button.", "الإعدادات ثم الصحة تعرض تحديثات التطبيق وزر «افحص الآن»."),
        T("Your computer registers itself once GitHub (gh) is signed in. If it has not, Registry offers Register this machine.", "يسجّل حاسوبك نفسه متى سُجّل الدخول إلى GitHub (gh). وإن لم يفعل ففي السجل زر «سجّل هذا الجهاز»."),
      ],
    },
    {
      head: T("Good to know", "جيد أن تعرف"),
      items: [
        T("Your GitHub account must be on a databayt repository. Accept the invitation from your GitHub email first.", "يجب أن يكون حسابك على GitHub في أحد مستودعات databayt. اقبل الدعوة من بريد GitHub أولاً."),
        T("The app moves you off the chat only at launch, and only to Install or Settings.", "لا ينقلك التطبيق من المحادثة إلا عند التشغيل، وإلى التثبيت أو الإعدادات فقط."),
      ],
    },
  ],
}

export const START: Page[] = [START_PAGE, MACHINE_PAGE, FIRST_DAY_PAGE]
