// docs/stations/doors — station 1 of the orderchain: the six doors, one page each. Chat is written from this repo's code;
// issues, jobs, WhatsApp, Slack and the terminal live in kun's scripts.
// A code reference is "<path under src/components> <identifier>": the identifier really occurs in that file and is the thing
// that does the step (chat/chat-submit.ts submitText). No line numbers: they go stale. An issue is "kun#269".
import type { Page } from "../config.ts"
import { CHAT_CHART } from "./chat-chart.ts"
import { CHAT_DETAIL } from "./chat-detail.ts"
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
        { page: "order-doors-issues", mark: "/logos/github.svg", text: T("A teammate's ask, a sprint task or a user's report.", "طلب زميل أو مهمة سبرنت أو بلاغ مستخدم.") },
        { page: "order-doors-jobs", mark: "clock", text: T("Work that starts by the clock.", "عمل يبدأ في موعده.") },
        { page: "order-doors-whatsapp", mark: "/logos/whatsapp.svg", text: T("Fixed commands from the owner's phone.", "أوامر ثابتة من هاتف المالك.") },
        { page: "order-doors-slack", mark: "/logos/slack.svg", text: T("A message, answered in its own thread.", "رسالة يأتي الرد عليها في سلسلتها.") },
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
  lead: T("The home screen is one control room: choose, fine-tune, type or speak, and the answer comes back in the same place. Parts 2 to 5 of the chart work in any order. Click a model to change it.", "الشاشة الرئيسية غرفة تحكم واحدة: اختر واضبط واكتب أو تكلّم، وتعود الإجابة في المكان نفسه. الأجزاء من 2 إلى 5 في المخطط تعمل بأي ترتيب. اضغط على نموذج لتغييره."),
  blocks: [
    {
      head: T("The models", "النماذج"),
      models: ["who", "claude", "first", "fallback", "aloud"],
    },
    {
      head: T("Fixed by the app", "يثبّتها التطبيق"),
      models: ["refine", "hear", "clean"],
    },
    {
      head: T("The lanes, as a network", "المسارات على شكل شبكة"),
      network: "lanes",
    },
    {
      head: T("From a message to an answer", "من الرسالة إلى الإجابة"),
      phases: CHAT_CHART,
      details: CHAT_DETAIL,
    },
    {
      head: T("Where a chat starts", "من أين تبدأ المحادثة"),
      items: [
        T("You type a first message and press Enter, or speak it.", "تكتب رسالة أولى وتضغط Enter، أو تقولها."),
        T("You tap one of the three options, or its pencil to edit it first.", "تلمس أحد الخيارات الثلاثة، أو قلمه لتعدّله أولاً."),
        T("The New tab sends by itself, 5 seconds after it has enough. Tab puts it in the box instead.", "يرسل تبويب «جديد» وحده بعد 5 ثوانٍ من اكتفائه. وTab يضعه في المربع بدلاً من ذلك."),
        T("A /command, a task or a film stage, an old chat you open again, or a «Change with Kun» draft.", "أمر بشرطة مائلة، أو مهمة أو مرحلة فيلم، أو محادثة قديمة تفتحها ثانية، أو مسودة «غيّر مع كُن»."),
        T("A ?prompt= address only fills the box: nothing starts until you send.", "عنوان ?prompt= يملأ المربع فقط: لا يبدأ شيء حتى ترسل."),
      ],
    },
    {
      head: T("Where a chat ends", "أين تنتهي المحادثة"),
      items: [
        T("An answer, with its folded line, the next message in grey, and Edit or ask again.", "إجابة، مع سطرها المطوي، والرسالة التالية بالرمادي، وعدّل أو اطلب ثانية."),
        T("A plan to accept, questions to answer card by card, or the split into steps.", "خطة تعتمدها، أو أسئلة تجيب عنها بطاقة بعد أخرى، أو تقسيم إلى خطوات."),
        T("An error with Retry, or Stop at any time.", "خطأ مع «أعد المحاولة»، أو «أوقف» في أي وقت."),
        T("A short reply to small talk: no session starts, so the next message is a first message again.", "رد قصير على حديث عابر: لا تبدأ جلسة، فتُعدّ الرسالة التالية أولى من جديد."),
        T("A line that stops it: private work for another agent, a named agent that is not ready, or a command's own reply. Your words stay.", "سطر يوقفها: عمل خاص لوكيل آخر، أو وكيل مسمّى غير جاهز، أو رد أمر. وتبقى كلماتك."),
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
      head: T("Not working yet", "ما لا يعمل بعد"),
      track: [
        R("No offline message: an offline send fails as a run error", "لا رسالة عند انقطاع الإنترنت: يفشل الإرسال كخطأ تشغيل", "chat/use-chat-run.ts onEvent", "gap"),
        R("Stop does not cancel a brief that is already being written", "الإيقاف لا يلغي صياغة بدأت بالفعل", "chat/refine.rs REFINE_SECS", "gap"),
        R("“Ask Codex to …” changes the agent for later chats too", "«اطلب من Codex …» يغيّر الوكيل للمحادثات اللاحقة أيضاً", "chat/target-pure.ts writeTarget", "gap"),
      ],
    },
  ],
}

const ISSUES_PAGE: Page = {
  id: "order-doors-issues",
  parent: "order-doors",
  title: T("Issues", "القضايا"),
  lead: T("Work enters as a GitHub issue in three ways. A teammate's ask waits for the owner's yes. A sprint task and a user's report run without it.", "يدخل العمل في قضية على GitHub بثلاث طرق. طلب الزميل ينتظر موافقة المالك، أما مهمة السبرنت وبلاغ المستخدم فيعملان بدونها."),
  blocks: [
    {
      head: T("A teammate's ask", "طلب زميل"),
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
      head: T("A user's report", "بلاغ مستخدم"),
      flow: [
        S("start", "Someone presses Report an issue in a product", "يضغط شخص «الإبلاغ عن مشكلة» في أحد المنتجات"),
        S("step", "The first Kun app to claim it judges it", "يحكم عليه أول تطبيق Kun يحجزه"),
        S("ask", "What is it?", "ما هو؟", undefined, undefined, [
          B("gibberish", "كلام بلا معنى", [S("end", "Rejected, with the reason", "يُرفض مع ذكر السبب")]),
          B("a question", "سؤال", [S("end", "The support desk answers", "يجيب عنه مكتب الدعم")]),
          B("not clear, or risky", "غير واضح أو خطر", [S("end", "Held in Needs you for a person", "ينتظر شخصًا في «يحتاجك»")]),
          B("a bug", "خلل", [S("step", "Taken: it shows in the Issues tab", "يُقبل ويظهر في تبويب القضايا")]),
        ]),
        S("ask", "Does a test reproduce the bug?", "هل يعيد اختبارٌ إنتاج الخلل؟", undefined, undefined, [
          B("no", "لا", [S("end", "Held for a person", "ينتظر شخصًا")]),
          B("yes", "نعم", [S("step", "Fixed, checked, and released at night", "يُصلح ويُفحص ويُنشر ليلًا")]),
        ]),
        S("end", "The issue waits for its review", "تنتظر القضية مراجعتها"),
      ],
    },
    {
      head: T("Limits", "الحدود"),
      items: [
        T("Issues from before 15 December 2026 are out. They stay open and unchanged.", "القضايا الأقدم من 15 ديسمبر 2026 خارج الباب، وتبقى مفتوحة كما هي."),
        T("Asks: five runs a day. Sprint tasks: twelve. 30 minutes each at most.", "الطلبات: خمسة تشغيلات في اليوم. ومهام السبرنت: اثنا عشر. و30 دقيقة لكل منها كحد أقصى."),
        T("Editing an ask after the question cancels the yes.", "تعديل الطلب بعد السؤال يلغي الموافقة."),
        T("Reports: at most three fixes a night. Login, money and the database always wait for a person.", "البلاغات: ثلاثة إصلاحات في الليلة كحد أقصى. أما الدخول والمال وقاعدة البيانات فتنتظر شخصًا دائمًا."),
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
