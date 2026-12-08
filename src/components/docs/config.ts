// docs — the guide, as typed data. Short, plain, second person; en + ar. Add a page by adding an object to PAGES.

import { DEPARTMENT } from "./stations/department.ts"
import { DOORS } from "./stations/doors.ts"
import { GABRIEL } from "./stations/gabriel.ts"
import { GATE } from "./stations/gate.ts"
import { LEDGER } from "./stations/ledger.ts"
import { PROMPT } from "./stations/prompt.ts"
import { STEPS } from "./stations/steps.ts"

export interface Text {
  en: string
  ar: string
}

export interface Block {
  /** A short heading above the lines (optional). */
  head?: Text
  /** Paragraphs. */
  lines?: Text[]
  /** A list of steps or items; each is one line. */
  items?: Text[]
  /** A flowchart drawn under the lines (flow.tsx). */
  flow?: FlowStep[]
  /** Solution tracking: each row is one behaviour, the code that does it, and whether it works today. */
  track?: Track[]
}

/** Where a behaviour stands: it works in the code today, it is a known gap, or it is planned for later. */
export type Status = "works" | "gap" | "planned"

/**
 * One box of a flowchart. A sequence reads top to bottom; a box with `branches` is a question, and each branch is a
 * labelled column of its own. Branches that do not end (`end` / `fail`) meet again at the box after the question.
 */
export interface FlowStep {
  kind: "start" | "step" | "ask" | "end" | "fail"
  text: Text
  /** The file (and line) that does this step. */
  code?: string
  status?: Status
  branches?: { label: Text; steps: FlowStep[] }[]
}

export interface Track {
  text: Text
  code: string
  status: Status
}

export interface Page {
  id: string
  title: Text
  /** One sentence under the title. */
  lead: Text
  blocks: Block[]
  /** The banner's own title, when it differs from the index title. */
  heading?: Text
  /** A drawn view rendered in place of `blocks` (the orderchain). */
  view?: "order"
  /** The id of the page this one sits under; the index indents it beneath its parent. */
  parent?: string
}

export const copy = {
  title: { en: "Docs", ar: "الوثائق" },
  guide: { en: "Guide", ar: "الدليل" },
  index: { en: "Index", ar: "الفهرس" },
  viewColumns: { en: "Columns", ar: "أعمدة" },
  viewIcons: { en: "Icons", ar: "أيقونات" },
} as const

export const PAGES: Page[] = [
  {
    id: "order",
    title: { en: "Orderchain", ar: "سلسلة الترتيب" },
    lead: {
      en: "One path for every request, from any door: the shape of the company, the context a run sees, the first message computed, delegation step by step, and one box that reaches every channel. What the ledger learns flows back to the gate.",
      ar: "مسار واحد لكل طلب، من أي باب: شكل الشركة، والسياق الذي يراه التشغيل، والرسالة الأولى محسوبة، والتفويض خطوة بخطوة، وصندوق واحد يصل إلى كل القنوات. وما يتعلمه السجل يعود إلى البوابة.",
    },
    blocks: [],
    view: "order",
  },
  // ---- the seven stations of the orderchain (databayt/machine#72): one page each, opened from the chain figure or the index ----
  ...DOORS,
  ...GATE,
  ...PROMPT,
  ...GABRIEL,
  ...DEPARTMENT,
  ...STEPS,
  ...LEDGER,
  {
    id: "start",
    title: { en: "Start", ar: "البداية" },
    lead: {
      en: "Machine is where you drive the databayt organization: take work, ask agents, and see what is healthy.",
      ar: "الآلة هي المكان الذي تدير منه منظمة databayt: تأخذ العمل، وتسأل الوكلاء، وترى ما هو سليم.",
    },
    blocks: [
      {
        head: { en: "The sidebar", ar: "الشريط الجانبي" },
        items: [
          { en: "Issues: the work waiting for someone. Take one.", ar: "القضايا: العمل الذي ينتظر أحداً. خذ واحدة." },
          { en: "Sessions: your past and running chats with agents.", ar: "الجلسات: محادثاتك السابقة والجارية مع الوكلاء." },
          { en: "Terminal: a shell, when you need one.", ar: "الطرفية: سطر أوامر عند الحاجة." },
          { en: "Plugins: connectors and apps you can sign in to.", ar: "الإضافات: موصّلات وتطبيقات تسجّل الدخول إليها." },
          { en: "Root: your .claude folder and your repos, in columns.", ar: "الجذر: مجلد .claude ومستودعاتك في أعمدة." },
          { en: "Machines: the computers in the team.", ar: "الأجهزة: حواسيب الفريق." },
          { en: "Settings: who you are, your language, your department.", ar: "الإعدادات: من أنت ولغتك وقسمك." },
          { en: "Docs: this guide.", ar: "الوثائق: هذا الدليل." },
          { en: "Wallet: what you did, what it is worth, what you are owed.", ar: "المحفظة: ما فعلته وقيمته وما تستحقه." },
        ],
      },
      {
        lines: [{ en: "Start at Issues. Everything else supports it.", ar: "ابدأ من القضايا. وكل شيء آخر يخدمها." }],
      },
    ],
  },
  {
    id: "issue",
    title: { en: "Take an issue and fix it", ar: "خذ قضية وأصلحها" },
    lead: { en: "From a waiting issue to a closed one, in four moves.", ar: "من قضية تنتظر إلى قضية مغلقة، في أربع خطوات." },
    blocks: [
      {
        items: [
          { en: "Open Issues and read the banner at the top.", ar: "افتح القضايا واقرأ الشريط في الأعلى." },
          { en: "Open on GitHub shows the issue in your browser.", ar: "افتح على GitHub يعرض القضية في المتصفح." },
          { en: "Take assigns the issue to you, so no one else starts it.", ar: "خذ تسند القضية إليك، فلا يبدأها غيرك." },
          { en: "Reply writes a comment on GitHub, in your name.", ar: "ردّ يكتب تعليقاً على GitHub باسمك." },
          { en: "Click the issue and the chat opens with the issue already written in it. Send it to an agent.", ar: "اضغط على القضية فتفتح المحادثة وفيها القضية مكتوبة. أرسلها إلى وكيل." },
        ],
      },
      {
        head: { en: "Workflows and keywords", ar: "المسارات والكلمات" },
        lines: [
          {
            en: "Under the chat box the workflows and keywords follow the issue you picked: the words that fit this work are already there. Click one to add it.",
            ar: "تحت مربع المحادثة تتبع المسارات والكلمات القضية التي اخترتها: الكلمات المناسبة لهذا العمل موجودة. اضغط على واحدة لإضافتها.",
          },
        ],
      },
    ],
  },
  {
    id: "chat",
    title: { en: "Drive agents and chat models", ar: "قُد الوكلاء ونماذج المحادثة" },
    lead: { en: "One chat box, many targets. You pick who answers.", ar: "مربع محادثة واحد وأهداف كثيرة. وأنت تختار من يجيب." },
    blocks: [
      {
        head: { en: "The target picker", ar: "منتقي الهدف" },
        items: [
          { en: "Kun: the organization's own agent, with its keywords and skills.", ar: "كن: وكيل المنظمة نفسها بكلماتها ومهاراتها." },
          { en: "Claude Code, Codex, Antigravity, opencode, Hermes: coding agents that run on this computer.", ar: "Claude Code وCodex وAntigravity وopencode وHermes: وكلاء برمجة تعمل على هذا الحاسوب." },
          { en: "ChatGPT, Claude, Gemini seats: the chat models, through the seat you are signed in to.", ar: "مقاعد ChatGPT وClaude وGemini: نماذج المحادثة عبر المقعد الذي سجّلت الدخول إليه." },
        ],
      },
      {
        lines: [
          { en: "Pick a target, write what you want, send. The answer stays in Sessions.", ar: "اختر هدفاً، واكتب ما تريد، وأرسل. وتبقى الإجابة في الجلسات." },
          { en: "A target that is not ready says why. Fix it in Health.", ar: "الهدف غير الجاهز يقول السبب. أصلحه من الصحة." },
        ],
      },
    ],
  },
  {
    id: "plugins",
    title: { en: "Plugins", ar: "الإضافات" },
    lead: { en: "Connectors and apps the agents can use for you.", ar: "موصّلات وتطبيقات يستخدمها الوكلاء لأجلك." },
    blocks: [
      {
        items: [
          { en: "Open Plugins and find the card of the service.", ar: "افتح الإضافات وابحث عن بطاقة الخدمة." },
          { en: "Press Sign in on the card and finish in the window that opens.", ar: "اضغط تسجيل الدخول على البطاقة وأكمل في النافذة التي تفتح." },
          { en: "The card says when it is connected. Agents can use it from then on.", ar: "تقول البطاقة حين تتصل. ويستطيع الوكلاء استخدامها من حينها." },
        ],
      },
    ],
  },
  {
    id: "root",
    title: { en: "Root", ar: "الجذر" },
    lead: { en: "Your .claude folder and your repos, like Finder's columns.", ar: "مجلد .claude ومستودعاتك، مثل أعمدة Finder." },
    blocks: [
      {
        items: [
          { en: "Click a folder to open the next column.", ar: "اضغط على مجلد لتفتح العمود التالي." },
          { en: "Click a file to preview it on the right.", ar: "اضغط على ملف لتعاينه على اليمين." },
          { en: "Use it to read what the agents read: skills, rules, memory.", ar: "استخدمه لتقرأ ما يقرؤه الوكلاء: المهارات والقواعد والذاكرة." },
        ],
      },
    ],
  },
  {
    id: "machines",
    title: { en: "Machines", ar: "الأجهزة" },
    lead: { en: "The computers of the team, and the compute they offer.", ar: "حواسيب الفريق، والحوسبة التي تقدّمها." },
    blocks: [
      {
        items: [
          { en: "Your machine registers itself when you sign in with GitHub. There is nothing to fill in.", ar: "يسجّل جهازك نفسه عند دخولك بـ GitHub. لا شيء لتملأه." },
          { en: "Machines lists every computer, who it belongs to, and whether it is online.", ar: "تعرض الأجهزة كل حاسوب ولمن هو وهل هو متصل." },
          { en: "A machine can lend its compute to a task. You see who does what.", ar: "يستطيع الجهاز إعارة حوسبته لمهمة. وترى من يفعل ماذا." },
        ],
      },
    ],
  },
  {
    id: "health",
    title: { en: "Health", ar: "الصحة" },
    lead: { en: "Four buttons keep this computer ready.", ar: "أربعة أزرار تُبقي هذا الحاسوب جاهزاً." },
    blocks: [
      {
        items: [
          { en: "Install: puts what is missing on this computer.", ar: "ثبّت: يضع ما ينقص على هذا الحاسوب." },
          { en: "Check: reads every step and says which is ready.", ar: "افحص: يقرأ كل خطوة ويقول أيها جاهزة." },
          { en: "Update: brings the tools and the engine to the latest.", ar: "حدّث: يرفع الأدوات والمحرّك إلى الأحدث." },
          { en: "Heal: fixes what it safely can and tells you what only you can do.", ar: "أصلح: يعالج ما يستطيعه بأمان ويخبرك بما لا يفعله غيرك." },
        ],
      },
    ],
  },
  {
    id: "wallet",
    title: { en: "Wallet", ar: "المحفظة" },
    lead: { en: "Money and credit, in the open.", ar: "المال والتقدير، في العلن." },
    blocks: [
      {
        items: [
          { en: "What you did: your GitHub contributions, drawn as a year.", ar: "ما فعلته: مساهماتك على GitHub مرسومة كسنة." },
          { en: "How it is scored: the formula and its weights, written out.", ar: "كيف يُحتسب: المعادلة وأوزانها مكتوبة." },
          { en: "What you are owed: your points over everyone's points, times the pool.", ar: "ما تستحقه: نقاطك على نقاط الجميع، مضروبة في المال." },
          { en: "The ledger: every closed task, chained. Press Verify to check it yourself.", ar: "السجلّ: كل مهمة مغلقة، مسلسلة. اضغط تحقّق لتفحصه بنفسك." },
        ],
      },
    ],
  },
  {
    id: "messages",
    title: { en: "Messages", ar: "الرسائل" },
    lead: { en: "The company mailboxes, inside the app.", ar: "بريد الشركة داخل التطبيق." },
    blocks: [
      {
        lines: [
          {
            en: "Open Messages from the envelope in the sidebar. The sidebar lists the mailboxes, General (hi@databayt.org, support too) and Sales (sales@databayt.org), and under the open one its folders. Connect it once with its password: the app checks it with the mail server and keeps it in this computer's secure store, never on screen. Read a folder, press Reply or the pencil (New message) to write, and Send. A dot on the envelope means unread mail. Disconnect (under the list) forgets the password on this computer.",
            ar: "افتح الرسائل من أيقونة المغلف في الشريط الجانبي. يعرض الشريط الجانبي صندوقي «عام» (hi@databayt.org ويشمل الدعم) و«المبيعات» (sales@databayt.org) وتحت المفتوح منهما مجلداته. اربط الصندوق مرة واحدة بكلمة مروره: يفحصها التطبيق مع خادم البريد ويحفظها في المخزن الآمن لهذا الجهاز دون أن تظهر على الشاشة. اقرأ أي مجلد، واضغط ردّ أو القلم (رسالة جديدة) للكتابة ثم أرسل. النقطة على المغلف تعني بريداً غير مقروء. «افصل» (تحت القائمة) تنسى كلمة المرور على هذا الجهاز.",
          },
          {
            en: "Addresses autocomplete: type a few letters in To, Cc or a calendar event's guests and the company address books suggest names. Press the arrows and Enter, or click one. On a message from someone new, the small person icon next to the sender adds them to the address book.",
            ar: "تكتمل العناوين تلقائياً: اكتب بضعة أحرف في «إلى» أو «نسخة» أو في مدعوي حدث التقويم فتقترح دفاتر عناوين الشركة أسماء. استخدم الأسهم وEnter أو اضغط على اقتراح. وعلى رسالة من شخص جديد تضيفه أيقونة الشخص الصغيرة بجانب المرسل إلى دفتر العناوين.",
          },
        ],
      },
    ],
  },
  {
    id: "calendar",
    title: { en: "Calendar", ar: "التقويم" },
    lead: { en: "The company mailboxes' calendars, inside the app.", ar: "تقويمات بريد الشركة داخل التطبيق." },
    blocks: [
      {
        lines: [
          {
            en: "Open Calendar from the calendar icon in the sidebar. It uses the same login as Messages, so connect the mailbox there first. The sidebar holds the choices: Day, Week or Month, then hi@databayt.org or sales@databayt.org. Click an empty slot to write a new event, or an event to see who is invited and what they answered, then Edit or Delete. Add guests by address and the server emails the invitations for you. An invitation in your mail has Accept, Maybe and Decline: your answer goes back to the organizer from the server. The arrows beside the date move a step; the keys ← → move, T is today and N is a new event.",
            ar: "افتح التقويم من أيقونة التقويم في الشريط الجانبي. يستخدم تسجيل الدخول نفسه الذي تستخدمه الرسائل، فاربط البريد هناك أولاً. الخيارات في الشريط الجانبي: يوم أو أسبوع أو شهر، ثم hi@databayt.org أو sales@databayt.org. اضغط خانة فارغة لكتابة حدث جديد، أو اضغط حدثاً لترى من دُعي وبماذا ردّ، ثم عدّل أو احذف. أضف المدعوين بعناوينهم ويرسل الخادم الدعوات بالبريد عنك. وفي دعوة وصلتك بالبريد أزرار قبول وربما ورفض: يعود ردّك إلى المنظّم من الخادم. الأسهم بجوار التاريخ تنقلك خطوة، والمفاتيح ← → تنقل، وT لليوم، وN لحدث جديد.",
          },
        ],
      },
    ],
  },
  {
    id: "notes",
    title: { en: "Notes", ar: "الملاحظات" },
    lead: { en: "Plain notes the whole team shares, kept as files on your computer.", ar: "ملاحظات بسيطة يشاركها الفريق كله، محفوظة كملفات على جهازك." },
    blocks: [
      {
        lines: [
          {
            en: "Open Notes from the mail icon: the first menu in the line at the top (Messages, Calendar, Notes, Contacts) switches between them. You see your notes as tiles, newest first. Press the new note icon to start one, then just write: it saves by itself a moment after you stop typing. The sidebar lists your notes while Notes is open, and the one you are in is marked. The refresh icon syncs now; it also syncs on its own, so a teammate's change appears here without you doing anything. If two people edit the same note, the app keeps both: your version and a copy marked with a small split icon. The bin icon deletes a note for everyone.",
            ar: "افتح الملاحظات من أيقونة البريد: القائمة الأولى في السطر العلوي (الرسائل، التقويم، الملاحظات، جهات الاتصال) تنقلك بينها. تظهر ملاحظاتك بطاقات، الأحدث أولاً. اضغط أيقونة ملاحظة جديدة لتبدأ واكتب فقط: تُحفظ وحدها بعد توقفك عن الكتابة بلحظة. يعرض الشريط الجانبي ملاحظاتك ما دامت الملاحظات مفتوحة، وتُعلَّم التي أنت فيها. أيقونة التحديث تزامن فوراً، وتزامن الملاحظات وحدها أيضاً، فيظهر هنا تعديل زميلك دون أن تفعل شيئاً. وإذا عدّل شخصان الملاحظة نفسها يحتفظ التطبيق بالنسختين: نسختك ونسخة عليها أيقونة انقسام صغيرة. أيقونة سلة المحذوفات تحذف الملاحظة عند الجميع.",
          },
          {
            en: "A note can belong to a message or to a calendar event. In Messages, the note icon on a message starts a note tied to it; in Calendar, an event has the same icon. Those notes are listed on the message or the event.",
            ar: "قد تتبع الملاحظة رسالة أو حدثاً في التقويم. في الرسائل تبدأ أيقونة الملاحظة على الرسالة ملاحظة مرتبطة بها، وفي التقويم للحدث الأيقونة نفسها. تظهر هذه الملاحظات على الرسالة أو الحدث.",
          },
        ],
      },
    ],
  },
  {
    id: "contacts",
    title: { en: "Contacts", ar: "جهات الاتصال" },
    lead: { en: "The company address books, one list per mailbox.", ar: "دفاتر عناوين الشركة، قائمة لكل بريد." },
    blocks: [
      {
        lines: [
          {
            en: "Open Contacts from the mail icon, then the first menu in the line at the top and choose Contacts. The second menu picks the mailbox (General or Sales). You see its people by name; type in the box at the top to filter by name, email or company. The plus icon adds a person with a name and an email, the refresh icon reads the list again, and the bin icon beside a person removes them from the address book for everyone.",
            ar: "افتح جهات الاتصال من أيقونة البريد، ثم القائمة الأولى في السطر العلوي واختر جهات الاتصال. القائمة الثانية تختار البريد (العام أو المبيعات). تظهر أسماء الأشخاص مرتبة؛ اكتب في الخانة العلوية للتصفية بالاسم أو البريد أو الشركة. أيقونة الزائد تضيف شخصاً باسم وبريد، وأيقونة التحديث تقرأ القائمة من جديد، وأيقونة سلة المحذوفات بجانب الشخص تزيله من دفتر العناوين عند الجميع.",
          },
          {
            en: "The same contacts are suggested while you type in To when writing a message, and in a meeting's guests.",
            ar: "تُقترح جهات الاتصال نفسها وأنت تكتب في خانة «إلى» عند كتابة رسالة، وفي ضيوف الاجتماع.",
          },
        ],
      },
    ],
  },
  {
    id: "meetings",
    title: { en: "Meetings", ar: "الاجتماعات" },
    lead: { en: "A video room from any calendar event.", ar: "غرفة فيديو من أي حدث في التقويم." },
    blocks: [
      {
        lines: [
          {
            en: "When you write an event in Calendar, turn on Kun meeting. Open the event later and press the video icon to join: your microphone and camera start, and everyone who joins the same event is in the same room. The buttons at the bottom switch the microphone, the camera and screen sharing, and the red one leaves. When you leave, a note for the meeting is made and opened, so you can write what was decided.",
            ar: "عند كتابة حدث في التقويم فعّل اجتماع كن. افتح الحدث لاحقاً واضغط أيقونة الفيديو للانضمام: يبدأ الميكروفون والكاميرا، ويكون كل من ينضم إلى الحدث نفسه في الغرفة نفسها. الأزرار في الأسفل تبدّل الميكروفون والكاميرا ومشاركة الشاشة، والزر الأحمر للمغادرة. عند المغادرة تُنشأ ملاحظة للاجتماع وتُفتح، لتكتب ما تقرر.",
          },
        ],
      },
    ],
  },
  {
    id: "machine",
    title: { en: "Machine", ar: "الآلة" },
    heading: { en: "One desktop runs the whole company", ar: "سطح مكتب واحد يدير الشركة كلها" },
    lead: {
      en: "Machine is the app every databayt teammate opens to work: one chat to every agent, one gate in front of every request, and Kun's knowledge behind every answer.",
      ar: "الآلة هي التطبيق الذي يفتحه كل فرد في databayt ليعمل: محادثة واحدة إلى كل وكيل، وبوابة واحدة أمام كل طلب، ومعرفة كن خلف كل إجابة.",
    },
    blocks: [
      {
        head: { en: "What is inside", ar: "ما بداخله" },
        items: [
          { en: "src/: the interface, a static Next.js export bundled into the app. No server, no remote origin.", ar: "src/: الواجهة، تصدير ثابت من Next.js مدمج في التطبيق. بلا خادم وبلا مصدر بعيد." },
          { en: "src/components/<feature>/: one folder per screen. Its Rust, actions, pure logic and tests sit side by side.", ar: "src/components/<feature>/: مجلد لكل شاشة. فيه Rust والإجراءات والمنطق الصافي والاختبارات جنباً إلى جنب." },
          { en: "machine/: the Tauri 2 shell in Rust. It keeps the secrets, runs the agents and enforces the limits.", ar: "machine/: غلاف Tauri 2 بلغة Rust. يحفظ الأسرار ويشغّل الوكلاء ويفرض الحدود." },
          { en: "Kun is read, never copied: departments, formulas, skills and profiles come from the kun checkout on disk.", ar: "كن يُقرأ ولا يُنسخ: الأقسام والصيغ والمهارات والملفات الشخصية تأتي من نسخة kun على القرص." },
        ],
      },
      {
        head: { en: "Work on it", ar: "اعمل عليه" },
        items: [
          { en: "pnpm tauri dev opens the app with live reload on port 3000.", ar: "pnpm tauri dev يفتح التطبيق مع إعادة التحميل الحي على المنفذ 3000." },
          { en: "pnpm test and pnpm typecheck before every push; cargo test inside machine/ for the Rust.", ar: "pnpm test وpnpm typecheck قبل كل دفع؛ وcargo test داخل machine/ لكود Rust." },
          { en: "Every change starts from an issue on databayt/machine and lands on main.", ar: "كل تغيير يبدأ من قضية في databayt/machine ويصل إلى main." },
        ],
      },
    ],
  },
]

/** The pages that sit directly under `id`, in reading order. */
export const childrenOf = (id: string, pages: Page[] = PAGES): Page[] => pages.filter((p) => p.parent === id)

/** How deep a page sits: 0 for a top page, 1 under it, 2 under that. A missing parent stops the climb. */
export const depthOf = (page: Page, pages: Page[] = PAGES): number => {
  let depth = 0
  let at: Page | undefined = page
  while (at?.parent && depth < 16) {
    at = pages.find((p) => p.id === at!.parent)
    if (at) depth += 1
  }
  return depth
}

/** The ids from a top page down to `id`, in order: the selection of the columns view climbs `parent` once. */
export const pathOf = (id: string, pages: Page[] = PAGES): string[] => {
  const path: string[] = []
  let at = pages.find((p) => p.id === id)
  while (at && path.length < 16) {
    path.unshift(at.id)
    at = at.parent ? pages.find((p) => p.id === at!.parent) : undefined
  }
  return path
}
