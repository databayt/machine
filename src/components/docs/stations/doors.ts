// docs/stations/doors — station 1 of the orderchain: the six doors, one page each. Chat is written from this repo's code;
// issues, jobs, WhatsApp, Slack and the terminal live in kun's scripts.
// A code reference is "<path under src/components> <identifier>": the identifier really occurs in that file and is the thing
// that does the step (chat/content.tsx submitText). No line numbers: they go stale. An issue is "kun#269".
import type { Page } from "../config.ts"
import { B, R, S, T } from "./helpers.ts"

const DOORS_PAGE: Page = {
  id: "order-doors",
  parent: "order",
  title: T("Doors", "الأبواب"),
  lead: T("A door is where a request enters the company. There are six, and each one ends in work that leaves a record.", "الباب هو المكان الذي يدخل منه الطلب إلى الشركة. وهي ستة أبواب، ينتهي كل منها بعمل يترك أثراً."),
  blocks: [
    {
      head: T("The six doors", "الأبواب الستة"),
      cards: [
        { page: "order-doors-chat", mark: "chat", text: T("The box on the home screen.", "المربع في الشاشة الرئيسية.") },
        { page: "order-doors-issues", mark: "/logos/github.svg", text: T("A GitHub issue the owner says yes to.", "قضية على GitHub يوافق عليها المالك.") },
        { page: "order-doors-jobs", mark: "clock", text: T("Work that starts by the clock.", "عمل يبدأ في موعده.") },
        { page: "order-doors-whatsapp", mark: "/logos/whatsapp.svg", text: T("Fixed commands from the owner's phone.", "أوامر ثابتة من هاتف المالك.") },
        { page: "order-doors-slack", mark: "/logos/slack.svg", text: T("A message becomes a run, answered in its thread.", "رسالة تصبح تشغيلاً، ويأتي الرد في سلسلتها.") },
        { page: "order-doors-terminal", mark: "terminal", text: T("Claude Code, where most requests start.", "Claude Code، ومنها يبدأ معظم الطلبات.") },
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
  lead: T("The box on the home screen. You write what you want, and the answer comes back in the same place.", "المربع في الشاشة الرئيسية. تكتب ما تريد، وتعود الإجابة في المكان نفسه."),
  blocks: [
    {
      head: T("From a message to an answer", "من الرسالة إلى الإجابة"),
      flow: [
        S("start", "You write and press Enter", "تكتب وتضغط Enter", "chat/composer.tsx submit"),
        S("ask", "Is it the first message?", "هل هي الرسالة الأولى؟", "chat/content.tsx sendRouted", undefined, [
          B("no", "لا", [S("step", "It is corrected and recorded, and stays in the same department", "تُصحَّح وتُسجَّل، وتبقى في القسم نفسه", "gate/prepare.ts runPrepare")]),
          B("yes", "نعم", [
            S("step", "The gate picks the department and the formula. No model is called", "تختار البوابة القسم والصيغة. ولا يُستدعى أي نموذج", "gate/prepare.ts runPrepare"),
            S("step", "If something is still open, the first layer reads it: Haiku 5.5 or the 2B on this computer", "إن بقي شيء مفتوح تقرؤه الطبقة الأولى: Haiku 5.5 أو نموذج 2B على هذا الجهاز", "front/flow.ts frontStage"),
          ]),
        ]),
        S("ask", "Can the run start?", "هل يمكن أن يبدأ التشغيل؟", "chat/rust.rs ask", undefined, [
          B("no", "لا", [S("fail", "Private work runs only on Claude, with your own sign-in", "العمل الخاص لا يعمل إلا على Claude وبتسجيل دخولك أنت", "chat/rust.rs private_allowed")]),
          B("yes", "نعم", [S("step", "It runs on the agent you picked in Settings", "يعمل على الوكيل الذي اخترته في الإعدادات", "chat/rust.rs ask")]),
        ]),
        S("end", "The answer streams into the chat", "تتدفق الإجابة في المحادثة", "chat/content.tsx onEvent"),
      ],
    },
    {
      head: T("Compose with the menu", "ألّف الطلب من القائمة"),
      flow: [
        S("start", "Leave the box empty and press the gear", "اترك المربع فارغاً واضغط الترس", "chat/composer.tsx composedShown"),
        S("step", "Choose the sub-department and the block", "اختر القسم الفرعي والبلوك", "gear/content.tsx MenuSelect"),
        S("step", "Open the New tab and pick the choices, such as the kind of work", "افتح تبويب «جديد» واختر الخيارات، مثل نوع العمل", "gear/content.tsx stationCompose"),
        S("ask", "Do you want to edit it first?", "هل تريد تعديله أولاً؟", undefined, undefined, [
          B("yes", "نعم", [S("end", "Press Tab. The full request lands in the box", "اضغط Tab فينزل الطلب كاملاً في المربع", "chat/content.tsx draftComposed")]),
          B("no", "لا", [S("end", "Press the round button. It is sent at once, without the gate", "اضغط الزر الدائري فيُرسل فوراً، بلا بوابة", "chat/content.tsx startComposed")]),
        ]),
      ],
    },
    {
      head: T("The selects", "القوائم"),
      items: [
        T("Department, under the box: whose work this is.", "القسم، تحت المربع: لمن هذا العمل."),
        T("Repo, under the box: where the work happens. One that is not on this computer is cloned when you pick it.", "المستودع، تحت المربع: أين يجري العمل. وما ليس على هذا الجهاز يُستنسخ حين تختاره."),
        T("Sub-department, first in the menu: a part of the department, such as Web in Tech.", "القسم الفرعي، أول القائمة: جزء من القسم، مثل الويب في التقنية."),
        T("Block, beside it: one feature of the repo, or All.", "البلوك، بجانبه: ميزة واحدة من المستودع، أو الكل."),
        T("Each one remembers your choice, and all four travel with your message.", "يتذكر كل منها اختيارك، وترافق الأربعة رسالتك."),
      ],
    },
    {
      head: T("The tabs", "التبويبات"),
      items: [
        T("New: the choices that write a request for you.", "جديد: الخيارات التي تكتب لك طلباً."),
        T("Work tabs: the department's own work, such as Issues in Tech, Funnel and Waves in Sales, or Draft and Publish in Marketing.", "تبويبات العمل: عمل القسم نفسه، مثل المسائل في التقنية، والقمع والموجات في المبيعات، والمسودة والنشر في التسويق."),
        T("Jobs: the scheduled jobs of the department, where it has some.", "المهام: المهام المجدولة للقسم، إن وُجدت."),
        T("Some tabs show only for a certain sub-department, repo or block.", "بعض التبويبات لا يظهر إلا لقسم فرعي أو مستودع أو بلوك معيّن."),
      ],
    },
    {
      head: T("The box", "المربع"),
      items: [
        T("Up to three options suggest what to do next. A tap never sends a message.", "حتى ثلاثة خيارات تقترح ما تفعله بعد ذلك. واللمس لا يرسل رسالة أبداً."),
        T("Type / for formulas and skills, and press Tab to take the grey text.", "اكتب / للصيغ والمهارات، واضغط Tab لتأخذ النص الرمادي."),
        T("Press + to add files, links or a WhatsApp chat.", "اضغط + لإضافة ملفات أو روابط أو محادثة WhatsApp."),
        T("The mic turns speech into text on this computer. You read it, then send it.", "يحوّل الميكروفون الكلام إلى نص على هذا الحاسوب. تقرؤه ثم ترسله."),
      ],
    },
    {
      head: T("How a run ends", "كيف ينتهي التشغيل"),
      items: [
        T("An answer: a folded line under it shows how the run went.", "إجابة: وتحتها سطر مطوي يبيّن كيف جرى التشغيل."),
        T("A plan: press Accept and the work starts in the same session.", "خطة: اضغط «اعتمد الخطة» فيبدأ العمل في الجلسة نفسها."),
        T("Questions: answer them one card at a time.", "أسئلة: أجب عنها بطاقة بعد أخرى."),
        T("An error: press Retry to send the same words again.", "خطأ: اضغط «أعد المحاولة» لإرسال الكلمات نفسها."),
      ],
    },
    {
      head: T("Not working yet", "ما لا يعمل بعد"),
      track: [
        R("No offline message: an offline send fails as a run error", "لا رسالة عند انقطاع الإنترنت: يفشل الإرسال كخطأ تشغيل", "chat/content.tsx onEvent", "gap"),
        R("Stop does not cancel a brief that is already being written", "الإيقاف لا يلغي صياغة بدأت بالفعل", "chat/rust.rs REFINE_SECS", "gap"),
        R("“Ask Codex to …” changes the agent for later chats too", "«اطلب من Codex …» يغيّر الوكيل للمحادثات اللاحقة أيضاً", "chat/target-pure.ts writeTarget", "gap"),
      ],
    },
  ],
}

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

export const DOORS: Page[] = [DOORS_PAGE, CHAT_PAGE, ISSUES_PAGE, JOBS_PAGE, WHATSAPP_PAGE, SLACK_PAGE, TERMINAL_PAGE]
