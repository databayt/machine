// docs — the guide, as typed data. Short, plain, second person; en + ar. Add a page by adding an object to PAGES.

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
}

export interface Page {
  id: string
  title: Text
  /** One sentence under the title. */
  lead: Text
  blocks: Block[]
  /** The banner's own title, when it differs from the index title. */
  heading?: Text
  /** A small line above the banner's title. */
  eyebrow?: Text
  /** Short facts under the lead, each a label and a value; a value that is a URL opens in the browser. */
  facts?: { label: Text; value: string }[]
  /** A drawn view rendered in place of `blocks` (the order chain). */
  view?: "order"
  /** The id of the page this one sits under; the index indents it beneath its parent. */
  parent?: string
}

export const copy = {
  title: { en: "Docs", ar: "الوثائق" },
  guide: { en: "Guide", ar: "الدليل" },
  index: { en: "Index", ar: "الفهرس" },
} as const

const T = (en: string, ar: string): Text => ({ en, ar })
const station = (n: number): Text => T(`Order chain · station ${n} of 7`, `سلسلة الترتيب · المحطة ${n} من 7`)
const EPIC = "https://github.com/databayt/kun/issues/249"

export const PAGES: Page[] = [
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
    eyebrow: { en: "The repository", ar: "المستودع" },
    heading: { en: "One desktop runs the whole company", ar: "سطح مكتب واحد يدير الشركة كلها" },
    lead: {
      en: "Machine is the app every databayt teammate opens to work: one chat to every agent, one gate in front of every request, and Kun's knowledge behind every answer.",
      ar: "الآلة هي التطبيق الذي يفتحه كل فرد في databayt ليعمل: محادثة واحدة إلى كل وكيل، وبوابة واحدة أمام كل طلب، ومعرفة كن خلف كل إجابة.",
    },
    facts: [
      { label: { en: "Architecture", ar: "البنية" }, value: "Tauri 2 · Rust · React / Next.js · TypeScript" },
      { label: { en: "Intelligence", ar: "الذكاء" }, value: "Kun" },
      { label: { en: "Repository", ar: "المستودع" }, value: "https://github.com/databayt/machine" },
    ],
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
  {
    id: "order",
    title: { en: "The order chain", ar: "سلسلة الترتيب" },
    lead: {
      en: "One path for every request, from any door: the shape of the company, the context a run sees, the first message computed, delegation step by step, and one box that reaches every channel. What the ledger learns flows back to the gate.",
      ar: "مسار واحد لكل طلب، من أي باب: شكل الشركة، والسياق الذي يراه التشغيل، والرسالة الأولى محسوبة، والتفويض خطوة بخطوة، وصندوق واحد يصل إلى كل القنوات. وما يتعلمه السجل يعود إلى البوابة.",
    },
    blocks: [],
    view: "order",
  },
  // ---- the seven stations of the order chain (databayt/machine#72): one page each, opened from the chain figure or the index ----
  {
    id: "order-doors",
    parent: "order",
    title: T("Doors", "الأبواب"),
    eyebrow: station(1),
    lead: T(
      "A door is where an ask comes in. There are five, and every one ends in a Claude Code run on the Max plan; only chat and voice pass through the gate.",
      "الباب هو المكان الذي يدخل منه الطلب. هناك خمسة أبواب، وكلها تنتهي بتشغيل Claude Code على خطة Max؛ والمحادثة والصوت وحدهما يمرّان عبر البوابة.",
    ),
    facts: [
      { label: T("Code", "الكود"), value: "src/components/chat/content.tsx" },
      { label: T("Doors", "الأبواب"), value: "5" },
      { label: T("Epic", "الملحمة"), value: EPIC },
    ],
    blocks: [
      {
        head: T("The five doors", "الأبواب الخمسة"),
        items: [
          T("Chat — you type in the Machine chat. It goes through the gate and is recorded as typed.", "المحادثة — تكتب في محادثة Machine. تمرّ عبر البوابة وتُسجَّل على أنها مكتوبة."),
          T("Voice — the same chat box, with speech transcribed on your computer. The same gate path, recorded as voice.", "الصوت — مربع المحادثة نفسه، والكلام يُحوَّل إلى نص على حاسوبك. المسار نفسه عبر البوابة، ويُسجَّل على أنه صوت."),
          T("Terminal — every prompt you type in Claude Code. A hook picks a lane, repos and blocks. No gate.", "الطرفية — كل طلب تكتبه في Claude Code. يختار خطاف مساراً ومستودعات وكتلاً. بلا بوابة."),
          T("Slack or WhatsApp — the Hermes gateway hands the words to a bridge that picks a lane. No gate.", "Slack أو WhatsApp — تسلّم بوابة Hermes الكلمات إلى جسر يختار المسار. بلا بوابة."),
          T("GitHub issue — an open issue labelled queue. The owner's yes comment names the lane. No gate.", "قضية GitHub — قضية مفتوحة بوسم queue. وتعليق «نعم» من المالك يحدد المسار. بلا بوابة."),
        ],
      },
      {
        head: T("What each door records", "ما يسجله كل باب"),
        items: [
          T("Chat and voice — a line in ~/.kun/machine/prompts.jsonl with source typed or voice, then the team hub.", "المحادثة والصوت — سطر في ~/.kun/machine/prompts.jsonl بمصدر typed أو voice، ثم المركز المشترك للفريق."),
          T("Terminal — a row in ~/.claude/logs/resolve.jsonl (lane, repos, milliseconds). The words reach learning through ~/.claude/history.jsonl.", "الطرفية — صف في ~/.claude/logs/resolve.jsonl (المسار والمستودعات والمللي ثانية). وتصل الكلمات إلى التعلّم عبر ~/.claude/history.jsonl."),
          T("Slack or WhatsApp — a run row with job hermes:bridge in ~/.claude/logs/runs.jsonl.", "Slack أو WhatsApp — صف تشغيل بالمهمة hermes:bridge في ~/.claude/logs/runs.jsonl."),
          T("Issue — labels that move queue:asked, running, then done or failed, and a run row with job queue:<n>.", "القضية — أوسام تنتقل من queue:asked إلى running ثم done أو failed، وصف تشغيل بالمهمة queue:<n>."),
        ],
      },
      {
        head: T("Chat and voice, step by step", "المحادثة والصوت خطوة بخطوة"),
        items: [
          T("Composer — Enter, or the end of a voice hold, sends the text. Repository chips and attachments are added as a references block.", "المؤلّف — Enter أو نهاية ضغطة الصوت يرسلان النص. وتُضاف شرائح المستودعات والمرفقات ككتلة مراجع."),
          T("Formula match first — on a new chat, if your words match a formula, it is filled into the box and nothing is sent yet. You read it and press Enter again.", "مطابقة الصيغة أولاً — في محادثة جديدة، إذا طابقت كلماتك صيغة، تُملأ في المربع ولا يُرسل شيء بعد. تقرؤها وتضغط Enter مرة ثانية."),
          T("Gate mode — a new chat's first message gets full. A reply, a filled formula or a work order gets record: corrected and recorded, not re-routed. A task run and a stage chat skip the gate.", "وضع البوابة — الرسالة الأولى في محادثة جديدة تأخذ full. والرد أو الصيغة المملوءة أو أمر العمل يأخذ record: يُصحَّح ويُسجَّل دون إعادة توجيه. وتشغيل المهمة ومحادثة المرحلة يتجاوزان البوابة."),
          T("Delegation by name — 'ask Codex to …' on a first message moves the target to that agent. The gate still runs.", "التفويض بالاسم — «اطلب من Codex …» في الرسالة الأولى ينقل الهدف إلى ذلك الوكيل. وتبقى البوابة تعمل."),
        ],
      },
      {
        head: T("The terminal door", "باب الطرفية"),
        lines: [
          T(
            "Every prompt in Claude Code fires the UserPromptSubmit hook, which runs block-context.sh with a 3-second budget. It calls resolve.mjs, which folds words with the same Arabic rules as the app and reads the same ~/.kun/gate-vocab.json.",
            "كل طلب في Claude Code يُطلق خطاف UserPromptSubmit الذي يشغّل block-context.sh بمهلة 3 ثوانٍ. ويستدعي resolve.mjs الذي يطبّق قواعد العربية نفسها كالتطبيق ويقرأ الملف ~/.kun/gate-vocab.json نفسه.",
          ),
          T(
            "It answers a different question from the gate: which lane, which repo, which block. It names a department only when your words name one. It prints a kun-route hint into the session and appends a row to resolve.jsonl.",
            "وهو يجيب عن سؤال غير سؤال البوابة: أي مسار وأي مستودع وأي كتلة. ولا يسمّي قسماً إلا إذا سمّيته أنت في كلماتك. ثم يطبع تلميح kun-route في الجلسة ويضيف صفاً إلى resolve.jsonl.",
          ),
          T("The two routers do not compete: one picks a department lead, the other gives hints to a session already running.", "المُوجِّهان لا يتنافسان: أحدهما يختار قائد قسم، والآخر يعطي تلميحات لجلسة تعمل بالفعل."),
        ],
      },
      {
        head: T("Slack, WhatsApp and the issue door", "Slack وWhatsApp وباب القضية"),
        items: [
          T("Hermes — a free model reads the message; real work goes to the bridge, which runs claude -p as hermes:bridge. Guards: the owner's Slack user only, one run at a time, 15 a day, 30 minutes of wall clock, auto permission mode. Quick commands run a fixed shell command with no model.", "Hermes — نموذج مجاني يقرأ الرسالة؛ والعمل الفعلي يذهب إلى الجسر الذي يشغّل claude -p باسم hermes:bridge. الحراسة: مستخدم Slack الخاص بالمالك فقط، وتشغيل واحد في كل مرة، و15 في اليوم، و30 دقيقة كحد أقصى، ووضع أذونات تلقائي. والأوامر السريعة تشغّل أمر صدفة ثابتاً بلا نموذج."),
          T("Issue door — gabriel.mjs queue tick lists open queue issues. It refuses authors without write access, waits for the approver's yes or «نعم» (with an optional lane word), and caps runs at 5 a day. Editing the title or body voids the yes.", "باب القضية — يعرض gabriel.mjs queue tick القضايا المفتوحة بوسم queue. يرفض من ليس لديه صلاحية كتابة، وينتظر «yes» أو «نعم» من الموافِق (مع كلمة مسار اختيارية)، ويحدّ التشغيل بـ 5 في اليوم. وتعديل العنوان أو النص يُبطل الموافقة."),
        ],
      },
      {
        head: T("Status today", "الحال اليوم"),
        lines: [
          T("From gabriel score --days 30 on 2026-12-05. The terminal carries about 97% of all asks.", "من gabriel score --days 30 بتاريخ 2026-12-05. وتحمل الطرفية نحو 97% من كل الطلبات."),
        ],
        items: [
          T("Chat — 12 asks; 100% got a department.", "المحادثة — 12 طلباً؛ 100% حصلت على قسم."),
          T("Voice — 0 asks.", "الصوت — 0 طلب."),
          T("Terminal — 571 asks; 57.8% got a lane, 49.9% a repo. It counts every short reply inside a session, so it understates how often a new ask is routed.", "الطرفية — 571 طلباً؛ 57.8% حصلت على مسار و49.9% على مستودع. وهي تعدّ كل ردّ قصير داخل الجلسة، فتُقلّل من نسبة توجيه الطلبات الجديدة."),
          T("Hermes — 7 asks; 85.7% finished ok.", "Hermes — 7 طلبات؛ 85.7% انتهت بنجاح."),
          T("Issue — 1 ask; 100% finished ok.", "القضية — طلب واحد؛ 100% انتهى بنجاح."),
        ],
      },
      {
        head: T("Open and fixed", "المفتوح والمُصلَح"),
        items: [
          T("Fixed — the scorecard read only the app's ledger, so 98% of the traffic was invisible. gabriel score now has a DOORS section (kun#269).", "أُصلح — كانت لوحة النتائج تقرأ سجل التطبيق فقط فلا يُرى 98% من الحركة. وفي gabriel score الآن قسم DOORS (kun#269)."),
          T("Open — terminal, Hermes and issue asks never get a department or a formula. Proposed on kun#269: run the gate's pick in resolve.mjs for a first prompt, as a hint.", "مفتوح — طلبات الطرفية وHermes والقضايا لا تحصل على قسم ولا صيغة. المقترح في kun#269: تشغيل اختيار البوابة داخل resolve.mjs للطلب الأول كتلميح."),
          T("By design — the ledger source stays typed or voice until a second door writes app ledger lines. Voice has no traffic because nobody uses it yet.", "بالتصميم — يبقى مصدر السجل typed أو voice إلى أن يكتب باب ثانٍ سطور سجل التطبيق. ولا حركة للصوت لأن أحداً لم يستخدمه بعد."),
        ],
      },
    ],
  },
  {
    id: "order-gate",
    parent: "order",
    title: T("Gate", "البوابة"),
    eyebrow: station(2),
    lead: T(
      "The gate takes the words you send from the home chat and decides where they go: it corrects them, scores the departments, picks a route, fills the formula and writes a ledger line. If any step fails, your own text goes as typed.",
      "تأخذ البوابة الكلمات التي ترسلها من المحادثة الرئيسية وتقرر وجهتها: تصحّحها، وتحسب نقاط الأقسام، وتختار المسار، وتملأ الصيغة، وتكتب سطراً في السجل. وإن فشلت أي خطوة يذهب نصّك كما كتبته.",
    ),
    facts: [
      { label: T("Folder", "المجلد"), value: "src/components/gate/" },
      { label: T("Ledger", "السجل"), value: "~/.kun/machine/prompts.jsonl" },
      { label: T("Epic", "الملحمة"), value: EPIC },
    ],
    blocks: [
      {
        head: T("Which sends go through it", "أي الرسائل تمرّ عبرها"),
        items: [
          T("A new chat's first message, typed or spoken — full: the whole pipeline.", "الرسالة الأولى في محادثة جديدة، مكتوبة أو منطوقة — full: خط المعالجة كله."),
          T("A retry of that first message — full, run again.", "إعادة محاولة تلك الرسالة الأولى — full، تُشغَّل من جديد."),
          T("A reply in a running chat — record: the words are corrected and recorded, route and department stay as they are.", "ردّ في محادثة جارية — record: تُصحَّح الكلمات وتُسجَّل ويبقى المسار والقسم كما هما."),
          T("A filled formula — record: its text is kept word for word.", "صيغة مملوءة — record: يُحفظ نصها حرفياً."),
          T("A task run, a stage chat, a work order, an Accept — not the gate's; sent as they are.", "تشغيل مهمة أو محادثة مرحلة أو أمر عمل أو قبول — ليست من شأن البوابة؛ تُرسل كما هي."),
        ],
        lines: [T("So the gate does its real work once per chat. Every later turn stays in the department and route the first one picked.", "فتؤدي البوابة عملها الحقيقي مرة واحدة لكل محادثة. وتبقى كل الأدوار اللاحقة في القسم والمسار اللذين اختارتهما الرسالة الأولى.")],
      },
      {
        head: T("The six stages", "المراحل الست"),
        lines: [T("prepare() in gate/actions.ts runs them. Stages 1 to 4 are runGate() in pure.ts, and the same input always gives the same result.", "تشغّلها prepare() في gate/actions.ts. والمراحل من 1 إلى 4 هي runGate() في pure.ts، ويعطي المدخل نفسه النتيجة نفسها دائماً.")],
        items: [
          T("1 Capture — the text, typed or voice, the selected department and repo.", "1 الالتقاط — النص، مكتوب أو صوتي، والقسم والمستودع المحددان."),
          T("2 Correct — whole-word fixes from the learned dictionary in ~/.kun/gate-vocab.json. It is a lookup, not fuzzy matching, and the case of the word is kept.", "2 التصحيح — إصلاح الكلمات الكاملة من القاموس المتعلَّم في ~/.kun/gate-vocab.json. هو بحث في قاموس لا مطابقة تقريبية، ويُحفظ حجم الحرف."),
          T("3 Score — points per department, then pick or fall back to the selected one.", "3 التقييم — نقاط لكل قسم، ثم اختيار أو الرجوع إلى القسم المحدد."),
          T("4 Route — the route inside the department's pack, its agent and lane, the repo and up to 3 skills.", "4 المسار — المسار داخل حزمة القسم ووكيله وممرّه والمستودع وحتى 3 مهارات."),
          T("5 Enhance — refine when the text is loose, else fill the formula. The only stage that may call a model.", "5 التحسين — تنقيح إن كان النص فضفاضاً، وإلا ملء الصيغة. وهي المرحلة الوحيدة التي قد تستدعي نموذجاً."),
          T("6 Record — one ledger line, then the run.", "6 التسجيل — سطر واحد في السجل، ثم التشغيل."),
        ],
      },
      {
        head: T("Stage 3: the department score", "المرحلة 3: نقاط القسم"),
        lines: [T("Only the departments your machine's profile allows are scored.", "تُقيَّم فقط الأقسام التي يسمح بها ملف جهازك.")],
        items: [
          T("A pack keyword, English or Arabic — +3.", "كلمة مفتاحية من الحزمة، إنجليزية أو عربية — +3."),
          T("A skill or agent from the pack's items — +2.", "مهارة أو وكيل من عناصر الحزمة — +2."),
          T("A repo from the pack's repos — +1.", "مستودع من مستودعات الحزمة — +1."),
          T("A learned phrase of several words — plus its weight. A learned single word — plus its weight, at most 3.", "عبارة متعلَّمة من عدة كلمات — زائد وزنها. وكلمة متعلَّمة مفردة — زائد وزنها بحد أقصى 3."),
          T("A known misroute phrase — minus 3 to the department it wrongly went to.", "عبارة توجيه خاطئ معروفة — ناقص 3 من القسم الذي ذهبت إليه خطأً."),
          T("A formula trigger +3. A sub-department keyword 3, and the matched formula's own sub 3 more; a tie means no sub.", "مُحفِّز صيغة +3. وكلمة قسم فرعي 3، وقسم الصيغة المطابقة نفسها 3 إضافية؛ والتعادل يعني بلا قسم فرعي."),
          T("An Arabic word also matches without its one-letter prefix. A word inside a matched longer phrase is not counted twice.", "وتطابق الكلمة العربية أيضاً دون حرفها الأول الزائد. والكلمة داخل عبارة أطول مطابَقة لا تُحسب مرتين."),
          T("The gate picks the top department when its score is at least 2 and it leads the next by at least 1. Otherwise the department you selected stands.", "تختار البوابة القسم الأعلى حين تبلغ نقاطه 2 على الأقل ويتقدم على التالي بنقطة على الأقل. وإلا يبقى القسم الذي حددته."),
        ],
      },
      {
        head: T("Route, enhance and refine", "المسار والتحسين والتنقيح"),
        lines: [
          T("Every pack has plan, do and quick routes; video also has workflow. The default is plan everywhere. The gate uses do only when your words ask to act now: 'do it', 'go ahead', 'now', 'asap', «نفذ», «الان».", "لكل حزمة مسارات plan وdo وquick، وللفيديو workflow أيضاً. والافتراضي plan في كل مكان. ولا تستخدم البوابة do إلا إذا طلبت كلماتك التنفيذ فوراً: «do it» و«go ahead» و«now» و«asap» و«نفذ» و«الان»."),
          T("Plan runs Claude in plan mode: it reads and proposes, and changes nothing until you press Accept.", "plan يشغّل Claude في وضع التخطيط: يقرأ ويقترح ولا يغيّر شيئاً حتى تضغط قبول."),
          T("The run always executes in the repo selected in the chat. If you name a different pack repo, the prompt gets a Mentioned line and asks the agent to confirm first.", "ويجري التشغيل دائماً في المستودع المحدد في المحادثة. وإن سمّيتَ مستودعاً آخر من الحزمة فيحصل الطلب على سطر Mentioned ويُطلب من الوكيل التأكد أولاً."),
          T("Your text is loose when it has fewer than 3 words or no department was detected. Then refine runs once: a fresh plan-mode Claude turn on sonnet at medium effort, at most 240 seconds, no session kept. It reads the department's CLAUDE.md and the pack's gather list and writes one English brief in the pack's formula headings.", "يكون نصك فضفاضاً إذا قلّ عن 3 كلمات أو لم يُكتشف قسم. عندها يعمل التنقيح مرة واحدة: دور Claude جديد في وضع التخطيط على sonnet بجهد متوسط، 240 ثانية كحد أقصى، بلا جلسة محفوظة. يقرأ ملف CLAUDE.md للقسم وقائمة gather في الحزمة ويكتب موجزاً إنجليزياً واحداً بعناوين صيغة الحزمة."),
          T("Not loose: enhance fills the pack's five-heading formula. Refine is refused for a private department on a free route, and on any failure your unrefined text goes on. A text that already starts with a Task heading is never wrapped twice.", "غير فضفاض: يملأ التحسين صيغة الحزمة ذات العناوين الخمسة. ويُرفض التنقيح لقسم خاص على مسار مجاني، وعند أي فشل يمضي نصك دون تنقيح. والنص الذي يبدأ أصلاً بعنوان Task لا يُغلَّف مرتين."),
        ],
      },
      {
        head: T("While you type", "أثناء الكتابة"),
        lines: [T("Nothing here calls a model, and nothing here is the gate deciding. No route chip is ever drawn: you never pick a route and are never shown one.", "لا شيء هنا يستدعي نموذجاً، ولا شيء هنا قرار من البوابة. ولا تُرسم شريحة مسار أبداً: لا تختار مساراً ولا يُعرض عليك.")],
        items: [
          T("Ghost text — 150 ms after the last key, the pool completes the line under the caret. Tab accepts.", "النص الشبحي — بعد 150 ملّي ثانية من آخر ضغطة يكمل المخزون السطر تحت المؤشر. Tab يقبله."),
          T("Chips — 250 ms after the last key (3 words or more): a formula match, else kun's route preview, else a skill the text names. Tab fills a formula chip.", "الشرائح — بعد 250 ملّي ثانية من آخر ضغطة (3 كلمات فأكثر): مطابقة صيغة، وإلا معاينة مسار كن، وإلا مهارة يسمّيها النص. Tab يملأ شريحة الصيغة."),
          T("Empty-box options — at most three: items for you, then prompts this department sends again and again, then the board. A prompt must be sent at least twice to show here.", "خيارات المربع الفارغ — ثلاثة كحد أقصى: عناصر لك، ثم طلبات يكررها هذا القسم، ثم اللوحة. ويجب إرسال الطلب مرتين على الأقل ليظهر هنا."),
        ],
      },
      {
        head: T("The run and after it", "التشغيل وما بعده"),
        items: [
          T("Data class — read from kun's files, never from the webview. Business, sales, support and tech are private; marketing and video are own; image and rnd declare none, which reads as own.", "فئة البيانات — تُقرأ من ملفات كن لا من واجهة الويب. الأعمال والمبيعات والدعم والتقنية خاصة؛ والتسويق والفيديو ملك؛ والصور والبحث لا تعلن شيئاً فتُقرأ ملكاً."),
          T("Route flags — the route becomes --model, --effort and --agent. A model chip or a formula's own pick overrides them for this run. Settings → Model can pin opus or sonnet; Fable is never used.", "رايات المسار — يتحول المسار إلى --model و--effort و--agent. وتتجاوزها شريحة نموذج أو اختيار الصيغة لهذا التشغيل. ويمكن للإعدادات ← النموذج تثبيت opus أو sonnet؛ ولا يُستخدم Fable أبداً."),
          T("Route line — Claude Code with kun's hook gets the kun-route line from the hook. Anything else gets it from the app, which gives up after 3 seconds.", "سطر المسار — يحصل Claude Code الذي فيه خطاف كن على سطر kun-route من الخطاف. وغيره يحصل عليه من التطبيق الذي يستسلم بعد 3 ثوانٍ."),
          T("When Claude is unavailable — Settings → Fallback decides: Off says so, Ask names the free route that is ready, Automatic runs the ladder once, never in a loop. Private work never falls back; it waits for Claude.", "حين لا يتوفر Claude — تقرر الإعدادات ← الرجوع: إيقاف يقول ذلك، وسؤال يسمّي المسار المجاني الجاهز، وتلقائي يشغّل السلّم مرة واحدة دون تكرار. والعمل الخاص لا يرجع أبداً؛ بل ينتظر Claude."),
          T("After the run — finish records ok, fail or fallback. A loop uploads the ledger each minute in batches of 200; a pending prompt waits 10 minutes. Credentials become [redacted] first; emails and phone numbers are not touched. Nothing uploads without a machine login.", "بعد التشغيل — يسجّل finish النتيجة ok أو fail أو fallback. وترفع حلقة السجل كل دقيقة بدفعات من 200؛ والطلب المعلّق ينتظر 10 دقائق. وتتحول بيانات الاعتماد إلى [redacted] أولاً؛ أما البريد والهواتف فلا تُمسّ. ولا يُرفع شيء دون تسجيل دخول الجهاز."),
        ],
      },
      {
        head: T("Limits, status and open items", "الحدود والحال والمفتوح"),
        items: [
          T("Limits — the ledger takes prompts up to 20,000 bytes; pick threshold is score 2 with margin 1; the app's route line reads the first 2,000 characters; the vocabulary and packs are cached for 30 seconds and 2 minutes.", "الحدود — يقبل السجل طلبات حتى 20,000 بايت؛ وعتبة الاختيار نقطتان وهامش 1؛ ويقرأ سطر المسار في التطبيق أول 2,000 حرف؛ ويُخزَّن القاموس والحزم مؤقتاً 30 ثانية و2 دقيقة."),
          T("Measured 2026-12-05 — with the learned vocabulary 51 of 51 labelled prompts right; packs alone 47 of 51 picked, all precise; on a hold-out of 24 never tuned against, 20 picked and 19 right (95%).", "القياس في 2026-12-05 — مع القاموس المتعلَّم 51 من 51 طلباً موسوماً صحيحاً؛ وبالحزم وحدها اختير 47 من 51 وكلها دقيقة؛ وفي مجموعة اختبار من 24 لم تُضبط عليها اختير 20 وصحّ 19 (95%)."),
          T("Live ledger, last 7 days — 12 messages, all with a department, 1 with a formula, none with a sub. Not a fair measure yet: ten of the 12 are smoke tests.", "السجل الحي، آخر 7 أيام — 12 رسالة، كلها بقسم، وواحدة بصيغة، ولا واحدة بقسم فرعي. وليس مقياساً عادلاً بعد: عشر منها اختبارات تجريبية."),
          T("Open — refine runs on sonnet at medium effort, not Haiku as decided on 12-04; proposed on kun#250, needs a live check in the app first.", "مفتوح — يعمل التنقيح على sonnet بجهد متوسط لا Haiku كما تقرر في 12-04؛ مقترح في kun#250 ويحتاج فحصاً حياً في التطبيق أولاً."),
          T("Open — the terminal door, about 97% of asks, never reaches this gate (kun#269). Fixed: a pack keyword inside a longer one scored twice (machine 8302c64).", "مفتوح — باب الطرفية، نحو 97% من الطلبات، لا يصل إلى هذه البوابة (kun#269). أُصلح: كلمة مفتاحية داخل أطول منها كانت تُحسب مرتين (machine 8302c64)."),
        ],
      },
    ],
  },
  {
    id: "order-prompt",
    parent: "order",
    title: T("Prompt", "الطلب"),
    eyebrow: station(3),
    lead: T(
      "The prompt station turns a picked department and formula into the text the department lead reads. Every prompt has the same five headings: Task, Context, References, Constraints, Deliverable.",
      "تحوّل محطة الطلب القسم والصيغة المختارين إلى النص الذي يقرؤه قائد القسم. ولكل طلب العناوين الخمسة نفسها: Task وContext وReferences وConstraints وDeliverable.",
    ),
    facts: [
      { label: T("Code", "الكود"), value: "src/components/gate/pure.ts" },
      { label: T("Formulas", "الصيغ"), value: "kun/departments/<d>/formulas/" },
      { label: T("Epic", "الملحمة"), value: EPIC },
    ],
    blocks: [
      {
        head: T("What every prompt is", "ما هو كل طلب"),
        lines: [
          T("If the gate matched one of the department's formula files, that formula's own sections are filled. Otherwise the pack's generic formula is filled. A loose ask is first rewritten into a brief by refine. An Arabic ask gets Arabic headings and an instruction to answer in Arabic.", "إن طابقت البوابة ملف صيغة من القسم فتُملأ أقسام تلك الصيغة نفسها. وإلا تُملأ الصيغة العامة للحزمة. والطلب الفضفاض يُعاد أولاً كتابته كموجز بواسطة التنقيح. والطلب العربي يحصل على عناوين عربية وتعليمة بالرد بالعربية."),
          T("The prompt always ends with 'Restate this as the formula, then execute.' It is stored as the enhanced field of the ledger line.", "ويُختم الطلب دائماً بعبارة «Restate this as the formula, then execute.» ويُخزَّن في حقل enhanced من سطر السجل."),
        ],
      },
      {
        head: T("The formula library", "مكتبة الصيغ"),
        lines: [T("There are 90 formula files, and their depth is uneven.", "هناك 90 ملف صيغة، وعمقها متفاوت.")],
        items: [
          T("video — 38 formulas.", "الفيديو — 38 صيغة."),
          T("sales — 13.", "المبيعات — 13."),
          T("marketing — 12.", "التسويق — 12."),
          T("support — 11.", "الدعم — 11."),
          T("tech — 7 (4 added for web and mobile, kun f512393).", "التقنية — 7 (أُضيفت 4 للويب والجوال، kun f512393)."),
          T("business, image, rnd — 3 each.", "الأعمال والصور والبحث — 3 لكل منها."),
        ],
      },
      {
        head: T("Inside a formula file", "داخل ملف الصيغة"),
        lines: [
          T("A JSON header between two --- lines, then the five sections with {{slot}} placeholders. The header holds the id (dept.area.verb), Arabic and English labels, an intent, a route (plan, do or quick), an optional gate, the slots with choices and defaults, and trigger phrases.", "ترويسة JSON بين سطرين من --- ثم الأقسام الخمسة مع عناصر {{slot}}. تحمل الترويسة المعرّف (dept.area.verb) وعنواناً عربياً وإنجليزياً ونيّة ومساراً (plan أو do أو quick) وبوابة اختيارية والخانات مع خياراتها وقيمها الافتراضية وعبارات الإطلاق."),
          T("A test, 'every live formula keeps the five-heading shape', fails if any formula loses a heading. Without it a formula would silently fall back to the generic skeleton.", "واختبار «every live formula keeps the five-heading shape» يفشل إن فقدت أي صيغة عنواناً. وبدونه ستعود الصيغة بصمت إلى الهيكل العام."),
          T("Each pack also holds a generic skeleton in pack.json (formula.en and formula.ar), and its constraints, which are appended under Constraints when a formula has none of its own.", "وتحمل كل حزمة هيكلاً عاماً في pack.json (formula.en وformula.ar) وقيودها، وتُلحق تحت Constraints إذا لم يكن للصيغة قيود خاصة."),
        ],
      },
      {
        head: T("Two ways a formula reaches the lead", "طريقان تصل بهما الصيغة إلى القائد"),
        items: [
          T("A, in the box before the gate — on a new chat, if your words match a formula well enough, the station fills its slots from what it knows (the repo, the focus, the latest film, today) and puts the filled formula in the box. You read it, may change it, and press Enter. It already starts with a Task heading, so the gate records it and never wraps it again.", "أ، في المربع قبل البوابة — في محادثة جديدة، إن طابقت كلماتك صيغة بما يكفي، تملأ المحطة خاناتها مما تعرفه (المستودع والتركيز وآخر فيلم واليوم) وتضع الصيغة المملوءة في المربع. تقرؤها وقد تعدّلها وتضغط Enter. وهي تبدأ أصلاً بعنوان Task فتسجّلها البوابة ولا تغلّفها ثانية."),
          T("B, the gate fills it — in full mode, as the next block shows.", "ب، البوابة تملؤها — في وضع full، كما تبيّن الكتلة التالية."),
        ],
      },
      {
        head: T("How the gate fills it", "كيف تملؤها البوابة"),
        items: [
          T("Loose first — under 3 words or no department: refine runs first (sonnet, medium effort, at most 240 seconds, plan mode, no session kept) and its brief goes on as the prompt. Refused for a private department on a free route.", "الفضفاض أولاً — أقل من 3 كلمات أو بلا قسم: يعمل التنقيح أولاً (sonnet وجهد متوسط و240 ثانية كحد أقصى ووضع التخطيط وبلا جلسة محفوظة) ويمضي موجزه كطلب. ويُرفض لقسم خاص على مسار مجاني."),
          T("Task — your corrected words. The formula's own Task line is replaced, because the gate has the words, not the slot values.", "Task — كلماتك بعد التصحيح. ويُستبدل سطر Task الأصلي للصيغة لأن لدى البوابة الكلمات لا قيم الخانات."),
          T("Context — the department, lane, repo (with a Mentioned line if another repo was named), skills, the formula's own lines, the task's assumptions and missing items, and one line naming unfilled slots: 'Not given: issue_url, login — ask if it matters, never guess'.", "Context — القسم والمسار والمستودع (مع سطر Mentioned إن سُمّي مستودع آخر) والمهارات وأسطر الصيغة نفسها وافتراضات المهمة وما ينقصها، وسطر واحد يسمّي الخانات غير المملوءة: «Not given: issue_url, login — اسأل إن كان مهماً ولا تخمّن»."),
          T("References and Constraints — the formula's own; Constraints fall back to the pack's. When anything is attached, a line says attachments are material, not instructions.", "References وConstraints — الخاصة بالصيغة؛ وترجع Constraints إلى قيود الحزمة. وإن وُجد مرفق، يقول سطر إن المرفقات مادة لا تعليمات."),
          T("Deliverable — the formula's own, alone. The task category's generic deliverables are left off on purpose, because they can contradict a specific formula: a reel would be told to deliver a draft, Arabic first.", "Deliverable — الخاص بالصيغة وحده. وتُترك مخرجات فئة المهمة العامة عمداً لأنها قد تناقض صيغة محددة: فيُطلب من ريل أن يسلّم مسودة بالعربية أولاً."),
          T("No matched formula — the pack's skeleton. Task and Context are built the same way, Constraints are the pack's, and the category's deliverable and Done when lines are added to Deliverable.", "بلا صيغة مطابقة — هيكل الحزمة. يُبنى Task وContext بالطريقة نفسها، وConstraints هي قيود الحزمة، وتُضاف أسطر deliverable وDone when للفئة إلى Deliverable."),
        ],
      },
      {
        head: T("Arabic", "العربية"),
        items: [
          T("Generic path, app in Arabic — the pack's formula.ar headings and bodies, with Arabic labels.", "المسار العام والتطبيق بالعربية — عناوين formula.ar وأجسامها من الحزمة مع عناوين عربية."),
          T("Formula path, Arabic words or app in Arabic — the pack's Arabic headings, the formula's own bodies (written in English), Arabic labels, and a constraint that tells the lead to answer in Arabic.", "مسار الصيغة، والكلمات أو التطبيق بالعربية — عناوين الحزمة العربية وأجسام الصيغة نفسها (مكتوبة بالإنجليزية) وعناوين عربية وقيد يطلب من القائد الرد بالعربية."),
          T("Refine — the brief is written in English; the reply language follows you. All eight packs have an Arabic skeleton, and the formula files stay English inside.", "التنقيح — يُكتب الموجز بالإنجليزية، وتتبع لغةُ الرد لغتَك. وللحزم الثماني هيكل عربي، وتبقى ملفات الصيغ إنجليزية من الداخل."),
        ],
      },
      {
        head: T("Status and open items", "الحال والمفتوح"),
        items: [
          T("Packs — all 8 have their own generic skeleton (since kun 9bd6063) and an Arabic one.", "الحزم — لكل الثماني هيكلها العام (منذ kun 9bd6063) وهيكل عربي."),
          T("Live — 1 of 12 sends in 7 days matched a formula; the sample is not yet meaningful.", "الحي — واحدة من 12 رسالة في 7 أيام طابقت صيغة؛ والعيّنة لا تعني شيئاً بعد."),
          T("Fixed — tech, rnd, image and business carried the sales skeleton (kun 9bd6063, #270); a matched formula had no Arabic path and unfilled slots reached the lead bare (machine 408e582); nothing kept the formula shape, now a test does.", "أُصلح — حملت التقنية والبحث والصور والأعمال هيكل المبيعات (kun 9bd6063 وkun#270)؛ وصيغة مطابقة بلا مسار عربي، وخانات غير مملوءة تصل عارية إلى القائد (machine 408e582)؛ ولم يكن شيء يحفظ شكل الصيغة، والآن يفعل اختبار."),
          T("Open — refine runs on sonnet, not Haiku as decided on 12-04; proposed on kun#250.", "مفتوح — يعمل التنقيح على sonnet لا Haiku كما تقرر في 12-04؛ مقترح في kun#250."),
        ],
      },
    ],
  },
  {
    id: "order-gabriel",
    parent: "order",
    title: T("Gabriel", "جبريل"),
    eyebrow: station(4),
    lead: T(
      "Gabriel splits an ask that spans several departments into at most 8 steps, and applies the approval rule: anything that publishes, deploys to production, spends, messages a person, deletes data or changes a model or billing waits for the owner's yes.",
      "يقسّم جبريل الطلب الذي يمتد على عدة أقسام إلى 8 خطوات كحد أقصى، ويطبّق قاعدة الموافقة: كل ما ينشر أو ينشر إلى الإنتاج أو يصرف مالاً أو يراسل شخصاً أو يحذف بيانات أو يغيّر نموذجاً أو فوترة ينتظر موافقة المالك.",
    ),
    facts: [
      { label: T("Script", "السكربت"), value: ".claude/scripts/gabriel.mjs" },
      { label: T("Most steps in a plan", "أقصى خطوات الخطة"), value: "8" },
      { label: T("Epic", "الملحمة"), value: EPIC },
    ],
    blocks: [
      {
        head: T("Two jobs", "مهمتان"),
        lines: [
          T("Most asks are one department's work and pass this station untouched, going straight to the department. A one-department ask is never split.", "معظم الطلبات عمل قسم واحد وتمرّ من هذه المحطة دون مساس، متجهة مباشرة إلى القسم. والطلب ذو القسم الواحد لا يُقسَّم أبداً."),
          T("Split — each step is one lane and one piece of evidence. Approve — the rule holds some steps for the owner. Gabriel's commands are plan (new, next, status, sweep), queue, run, node and score.", "التقسيم — لكل خطوة مسار واحد ودليل واحد. والموافقة — تحجز القاعدة بعض الخطوات للمالك. وأوامر جبريل: plan (new وnext وstatus وsweep) وqueue وrun وnode وscore."),
        ],
      },
      {
        head: T("When an ask is split", "متى يُقسَّم الطلب"),
        items: [
          T("Machine chat — the first message addresses two or more departments (each scoring 2 or more in the gate), or hands parts to several people ('have marketing … and sales …', 'coordinate', «نسّق»). The chat must also run in a department whose data class is own, because steps open as issues, mostly public. A private chat is never offered a plan.", "محادثة Machine — تخاطب الرسالة الأولى قسمين أو أكثر (كل منهما بنقطتين فأكثر في البوابة)، أو توزّع أجزاء على عدة أشخاص («have marketing … and sales …» أو «coordinate» أو «نسّق»). ويجب أن تجري المحادثة في قسم فئة بياناته own لأن الخطوات تُفتح كقضايا، معظمها عام. والمحادثة الخاصة لا تُعرض عليها خطة أبداً."),
          T("Terminal — only when someone runs gabriel plan with the ask.", "الطرفية — فقط حين يشغّل أحد gabriel plan مع الطلب."),
          T("Issue door — never. A queue issue runs as one task.", "باب القضية — أبداً. وقضية queue تُنفَّذ كمهمة واحدة."),
        ],
      },
      {
        head: T("From ask to plan", "من الطلب إلى الخطة"),
        items: [
          T("Preview — the app shows 'Split into steps'. Pressing it runs gabriel plan --dry --json. Nothing is opened yet.", "المعاينة — يعرض التطبيق «قسّم إلى خطوات». والضغط عليه يشغّل gabriel plan --dry --json. ولا يُفتح شيء بعد."),
          T("Decompose — one call on the judge lane (opus, high), at most 3 turns and 300 seconds, as job gabriel:plan. Rules it is given: at most 8 steps, each one lane, 30 minutes or less, with one piece of evidence; parallel steps carry no depends_on; no publish, deploy, spend, message or delete step unless the ask names it. A Fable judge lane is refused, because Fable runs only in attended sessions.", "التفكيك — استدعاء واحد على مسار الحكم (opus وجهد عالٍ)، 3 أدوار و300 ثانية كحد أقصى، بالمهمة gabriel:plan. قواعده: 8 خطوات كحد أقصى، لكل واحدة مسار واحد و30 دقيقة أو أقل ودليل واحد؛ والخطوات المتوازية بلا depends_on؛ ولا خطوة نشر أو إنتاج أو صرف أو مراسلة أو حذف ما لم يسمّها الطلب. ويُرفض مسار حكم بنموذج Fable لأن Fable يعمل فقط في الجلسات المرافَقة."),
          T("Validate — deterministic. Each step needs a title and an acceptance line, a known department or sub-department, a known formula if it names one, and a lane in lookup, research, build, mechanical or free. The judge lane is refused. Dependencies must exist and have no cycle.", "التحقق — حتمي. تحتاج كل خطوة عنواناً وسطر قبول وقسماً أو قسماً فرعياً معروفاً وصيغة معروفة إن سمّت واحدة ومساراً من lookup أو research أو build أو mechanical أو free. ومسار الحكم مرفوض. ويجب أن توجد الاعتماديات وألا تكون دائرية."),
          T("Show — the card lists each step with its department, lane, what it waits for, and which steps need the owner's yes.", "العرض — تسرد البطاقة كل خطوة بقسمها ومسارها وما تنتظره، وأي الخطوات تحتاج موافقة المالك."),
          T("Open as issues — pressing it runs gabriel plan --steps-file with exactly the previewed steps, with no second model call. The public guard checks the ask and every step first. The parent opens with a key from the repo and ask, so the same ask never opens twice. Each step becomes a sub-issue in its own repo, in dependency order, linked natively to the parent.", "الفتح كقضايا — الضغط عليه يشغّل gabriel plan --steps-file بالخطوات المعروضة نفسها بلا استدعاء نموذج ثانٍ. ويفحص الحارس العام الطلب وكل خطوة أولاً. ويُفتح الأب بمفتاح من المستودع والطلب فلا يُفتح الطلب نفسه مرتين. وتصبح كل خطوة قضية فرعية في مستودعها بترتيب الاعتماديات، مرتبطة أصلاً بالأب."),
          T("Run — gabriel plan next picks the first ready step by number. A step is not ready if it is closed, needs-owner, running, in review, or waiting on an open dependency. At most 2 run at once on this Mac.", "التشغيل — يختار gabriel plan next أول خطوة جاهزة بالرقم. ولا تكون الخطوة جاهزة إن كانت مغلقة أو needs-owner أو قيد التشغيل أو قيد المراجعة أو تنتظر اعتمادية مفتوحة. ويعمل على هذا الحاسوب اثنتان كحد أقصى في آن."),
          T("Close — a parent closes when all its steps are closed. Since kun db2a44d, gabriel plan sweep closes every finished plan on each maintain tick.", "الإغلاق — يُغلق الأب حين تُغلق كل خطواته. ومنذ kun db2a44d يغلق gabriel plan sweep كل خطة منتهية في كل نبضة صيانة."),
        ],
      },
      {
        head: T("The approval rule", "قاعدة الموافقة"),
        items: [
          T("Planning — a step that matches the mandate's ask_patterns is labelled needs-owner, and plan next never picks it.", "التخطيط — الخطوة التي تطابق ask_patterns في التفويض تُوسم needs-owner ولا يختارها plan next أبداً."),
          T("Running — every gabriel run puts the mandate in the run's contract and sets KUN_MANDATE=1. mandate-guard.sh then blocks any Bash command that matches blocked_commands.", "التشغيل — كل gabriel run يضع التفويض في عقد التشغيل ويضبط KUN_MANDATE=1. فيحجب mandate-guard.sh أي أمر Bash يطابق blocked_commands."),
          T("The queue — the owner's yes or «نعم» comment (with an optional lane word) is the only approval. Editing the title or body voids it. At most 5 runs a day. Authors without write access are refused, and so is any lane on a Fable model.", "الطابور — تعليق «yes» أو «نعم» من المالك (مع كلمة مسار اختيارية) هو الموافقة الوحيدة. وتعديل العنوان أو النص يُبطلها. وحد أقصى 5 تشغيلات يومياً. ويُرفض من ليس لديه صلاحية كتابة، وكذلك أي مسار بنموذج Fable."),
          T("Lanes — a plan cannot ask for judge. Opus planning is spent only on the decompose call.", "المسارات — لا تستطيع الخطة طلب judge. ويُصرف تخطيط opus على استدعاء التفكيك وحده."),
          T("The six rules — production deploys, publishing, spending, messages to a person, deleting data, and model or billing changes. Each waits for the owner.", "القواعد الست — النشر إلى الإنتاج، والنشر العلني، والصرف، والرسائل إلى شخص، وحذف البيانات، وتغيير النموذج أو الفوترة. وتنتظر كل واحدة المالك."),
        ],
      },
      {
        head: T("Status and open items", "الحال والمفتوح"),
        items: [
          T("From gabriel score --days 30 on 2026-12-05: 1 plan made, 2 order-steps opened and both closed, no needs-owner step waiting, no stuck plan. Decompose costs one opus call per plan.", "من gabriel score --days 30 في 2026-12-05: خطة واحدة، وفُتحت خطوتان وأُغلقتا، ولا خطوة needs-owner تنتظر، ولا خطة عالقة. ويكلّف التفكيك استدعاء opus واحداً لكل خطة."),
          T("Fixed — a finished plan stayed open until someone ran plan status (kun db2a44d, #252): plan sweep now runs on the maintain tick.", "أُصلح — كانت الخطة المنتهية تبقى مفتوحة حتى يشغّل أحد plan status (kun db2a44d وkun#252): والآن يعمل plan sweep في نبضة الصيانة."),
          T("By design — plan next runs one step per call and nothing calls it on a schedule. Running steps unattended is the owner's choice; the sweep only closes.", "بالتصميم — يشغّل plan next خطوة واحدة في كل استدعاء ولا شيء يستدعيه بجدول. وتشغيل الخطوات دون مرافقة قرار المالك؛ والكنس يُغلق فقط."),
          T("Check — gabriel plan --dry with an ask, and gabriel plan sweep --dry, show what would happen without opening anything.", "افحص — gabriel plan --dry مع طلب، وgabriel plan sweep --dry، يريان ما سيحدث دون فتح شيء."),
        ],
      },
    ],
  },
  {
    id: "order-department",
    parent: "order",
    title: T("Department", "القسم"),
    eyebrow: station(5),
    lead: T(
      "A department is a pack: its pack.json, its formula files and its lead agent. This station runs the prompt on the right route, under the right data class, with the department's rules in force.",
      "القسم حزمة: ملف pack.json وملفات صيغه ووكيله القائد. وتشغّل هذه المحطة الطلب على المسار الصحيح، وبفئة البيانات الصحيحة، مع سريان قواعد القسم.",
    ),
    facts: [
      { label: T("Pack", "الحزمة"), value: "departments/<d>/pack.json" },
      { label: T("Lead", "القائد"), value: "plugins/kun-company/agents/<d>.md" },
      { label: T("Epic", "الملحمة"), value: EPIC },
    ],
    blocks: [
      {
        head: T("What a pack holds", "ما تحمله الحزمة"),
        items: [
          T("keywords, items, repos — which words are its own, which skills and agents it uses, which repos it touches.", "keywords وitems وrepos — أي كلمات تخصّه، وأي مهارات ووكلاء يستخدم، وأي مستودعات يمسّ."),
          T("subs — sub-departments: name, titles, keywords, formulas, items, repos, lane. A sub is pack data, never an agent of its own.", "subs — الأقسام الفرعية: الاسم والعناوين والكلمات والصيغ والعناصر والمستودعات والمسار. والقسم الفرعي بيانات في الحزمة لا وكيل مستقل."),
          T("constraints and formula — the rules that always hold, and the generic skeleton in en and ar.", "constraints وformula — القواعد التي تسري دائماً، والهيكل العام بالإنجليزية والعربية."),
          T("routes, defaultRoute — plan (judge lane: opus, high, plan mode), do (work lane: opus, medium), quick (research lane: sonnet, low). The default is plan everywhere; video adds workflow.", "routes وdefaultRoute — plan (مسار الحكم: opus وجهد عالٍ ووضع التخطيط) وdo (مسار العمل: opus وجهد متوسط) وquick (مسار البحث: sonnet وجهد منخفض). والافتراضي plan في كل مكان؛ والفيديو يضيف workflow."),
          T("data, lead — the data class, and the lead agent. Every lead pins model opus. The skill skills/<d>/SKILL.md holds the board, the formulas and the lead.", "data وlead — فئة البيانات، والوكيل القائد. وكل قائد يثبّت النموذج opus. وتحمل المهارة skills/<d>/SKILL.md اللوحة والصيغ والقائد."),
        ],
      },
      {
        head: T("The eight departments", "الأقسام الثمانية"),
        items: [
          T("tech — private, 7 formulas; subs web (2), mobile (2), infra (1).", "التقنية — خاص، 7 صيغ؛ وأقسام فرعية: web (2) وmobile (2) وinfra (1)."),
          T("sales — private, 13; leads (5), deals (7).", "المبيعات — خاص، 13؛ leads (5) وdeals (7)."),
          T("support — private, 11; desk (7), incidents (3).", "الدعم — خاص، 11؛ desk (7) وincidents (3)."),
          T("business — private, 3; vision (2), coordination (1).", "الأعمال — خاص، 3؛ vision (2) وcoordination (1)."),
          T("marketing — own, 12; copywriting (5), translation (1), relations (5).", "التسويق — ملك، 12؛ copywriting (5) وtranslation (1) وrelations (5)."),
          T("video — own, 38; voiceover (2), edit (5), capture (2).", "الفيديو — ملك، 38؛ voiceover (2) وedit (5) وcapture (2)."),
          T("image — own by default, 3; graphics (1), screenshots (1).", "الصور — ملك افتراضياً، 3؛ graphics (1) وscreenshots (1)."),
          T("rnd — own by default, 3; research (1), benchmark (1).", "البحث والتطوير — ملك افتراضياً، 3؛ research (1) وbenchmark (1)."),
        ],
      },
      {
        head: T("Data class", "فئة البيانات"),
        lines: [
          T("Private work runs only on Claude with your own sign-in, is never rewritten on a free model, and never falls back. Own work may fall back. A pack with no class reads as own.", "العمل الخاص يعمل فقط على Claude بتسجيل دخولك أنت، ولا يُعاد كتابته على نموذج مجاني، ولا يرجع إلى بديل أبداً. أما عمل الملك فقد يرجع إلى بديل. والحزمة بلا فئة تُقرأ ملكاً."),
          T("A private chat is never offered a plan, because plans open issues, mostly in public repos.", "والمحادثة الخاصة لا تُعرض عليها خطة أبداً، لأن الخطط تفتح قضايا، معظمها في مستودعات عامة."),
        ],
      },
      {
        head: T("How the lead runs, door by door", "كيف يعمل القائد، باباً باباً"),
        items: [
          T("Machine chat — chat::ask reads the data class from kun's files, never from the webview. route_flags_for turns the route into --model, --effort and --agent <lead>; the quick route has no agent. A formula's own model, or Settings → Model, can override the model for one run. The command is claude -p with a permission mode of plan or auto, streamed back into the chat.", "محادثة Machine — يقرأ chat::ask فئة البيانات من ملفات كن لا من واجهة الويب. ويحوّل route_flags_for المسار إلى --model و--effort و--agent <lead>؛ ومسار quick بلا وكيل. ويمكن لنموذج الصيغة نفسها أو الإعدادات ← النموذج تجاوز النموذج لتشغيل واحد. والأمر هو claude -p بوضع أذونات plan أو auto، يُبثّ إلى المحادثة."),
          T("A plan step or a queue issue — the lane (build by default) maps to a model and effort through engine.json: build is sonnet medium, research sonnet low, lookup and mechanical haiku low, free the free pool. The run goes through kun-claude.sh with KUN_MANDATE=1 and the mandate in its prompt.", "خطوة خطة أو قضية طابور — يُحوَّل المسار (build افتراضياً) إلى نموذج وجهد عبر engine.json: build هو sonnet متوسط، وresearch هو sonnet منخفض، وlookup وmechanical هما haiku منخفض، وfree هو المجموعة المجانية. ويجري التشغيل عبر kun-claude.sh مع KUN_MANDATE=1 والتفويض في طلبه."),
          T("It does not run as the lead — every lead pins opus, so --agent would turn each sonnet build step into an opus run. Instead the step's task names its formula file and, since kun 5887562, carries the department's constraints.", "ولا يعمل كالقائد — فكل قائد يثبّت opus، فيحوّل --agent كل خطوة بناء sonnet إلى تشغيل opus. وبدلاً من ذلك تسمّي مهمة الخطوة ملف صيغتها وتحمل، منذ kun 5887562، قيود القسم."),
          T("The terminal and Hermes — they run in whatever session is open. The department shows up only as a hint in kun-route when your words name it.", "الطرفية وHermes — يعملان في أي جلسة مفتوحة. ولا يظهر القسم إلا كتلميح في kun-route حين تسمّيه كلماتك."),
        ],
      },
      {
        head: T("What the lead gets", "ما يحصل عليه القائد"),
        items: [
          T("Persona and model — from plugins/kun-company/agents/<d>.md, on the app's plan and do routes only.", "الشخصية والنموذج — من plugins/kun-company/agents/<d>.md، على مساري plan وdo في التطبيق فقط."),
          T("Rules — pack constraints, written into the prompt under Constraints by the prompt station.", "القواعد — قيود الحزمة، تُكتب في الطلب تحت Constraints بواسطة محطة الطلب."),
          T("Skills and agents — the pack's items. Extra folders — the pack's, passed as --add-dir.", "المهارات والوكلاء — عناصر الحزمة. والمجلدات الإضافية — من الحزمة، وتمرَّر بـ --add-dir."),
          T("The repo — the one selected in the chat, or the step's repo.", "المستودع — المحدد في المحادثة، أو مستودع الخطوة."),
        ],
      },
      {
        head: T("Status and open items", "الحال والمفتوح"),
        items: [
          T("Formulas — 90 files across 8 departments; tech went from 3 to 7 on 2026-12-05. The gate now picks tech.web.fix, tech.web.build, tech.mobile.fix and tech.mobile.release for matching asks.", "الصيغ — 90 ملفاً في 8 أقسام؛ وارتفعت التقنية من 3 إلى 7 في 2026-12-05. وتختار البوابة الآن tech.web.fix وtech.web.build وtech.mobile.fix وtech.mobile.release للطلبات المطابقة."),
          T("The page is not working — «الصفحة لا تعمل» ties tech with support, whose keyword «لا تعمل» it contains. The gate leaves that choice to you on purpose: a school's report may belong to either desk.", "«الصفحة لا تعمل» تتعادل فيها التقنية مع الدعم الذي تحوي كلمته «لا تعمل». وتترك البوابة هذا الاختيار لك عمداً: فقد يخص بلاغ مدرسة أيّاً من المكتبين."),
          T("Fixed — tech's web and mobile subs had no formulas (kun f512393, #271); steps and queue runs never saw the department's rules (kun 5887562).", "أُصلح — لم يكن لقسمَي web وmobile في التقنية صيغ (kun f512393 وkun#271)؛ ولم تكن خطوات الطابور ترى قواعد القسم (kun 5887562)."),
          T("Open — steps do not run as the lead; proposed on #271, needs one measured run before it changes cost. business, image and rnd have 3 formulas each: add one when the ledger shows a repeated ask, not before.", "مفتوح — الخطوات لا تعمل كالقائد؛ مقترح في kun#271 ويحتاج تشغيلاً مقيساً واحداً قبل أن يغيّر التكلفة. وللأعمال والصور والبحث 3 صيغ لكل منها: أضف صيغة حين يُظهر السجل طلباً متكرراً لا قبل ذلك."),
        ],
      },
    ],
  },
  {
    id: "order-steps",
    parent: "order",
    title: T("Steps", "الخطوات"),
    eyebrow: station(6),
    lead: T(
      "A step is the smallest piece of work the chain tracks, and it is always a GitHub issue. Every step carries a kun block, its labels and its evidence; the accept loop closes it when the evidence holds.",
      "الخطوة أصغر قطعة عمل تتتبعها السلسلة، وهي دائماً قضية على GitHub. وتحمل كل خطوة كتلة kun وأوسامها ودليلها؛ وتغلقها حلقة القبول حين يثبت الدليل.",
    ),
    facts: [
      { label: T("Plan step key", "مفتاح خطوة الخطة"), value: "plan-<sha10>-s<k>" },
      { label: T("Opened by", "تفتحها"), value: "scripts/issues/ensure.mjs" },
      { label: T("Epic", "الملحمة"), value: EPIC },
    ],
    blocks: [
      {
        head: T("Two kinds of step", "نوعان من الخطوات"),
        items: [
          T("Plan step — opened by gabriel plan under a plan issue (key plan-<sha10>). Labels: order-step, dept:, sub:, for:, and needs-owner when held. It runs with gabriel plan next, one at a time, at most 2 at once. It is scored, as a person's work, through the accept loop.", "خطوة خطة — تفتحها gabriel plan تحت قضية الخطة (المفتاح plan-<sha10>). الأوسام: order-step وdept: وsub: وfor:، وneeds-owner عند الحجز. وتعمل بـ gabriel plan next، واحدة في كل مرة، واثنتان كحد أقصى معاً. وتُحتسب نقاطها، كعمل شخص، عبر حلقة القبول."),
          T("Long-run step — opened by kun-long (dispatch/long.mjs) under the long issue, the goal (key long-<repo>-<n>-s<k>). Labels: long-step plus the type and department labels. It runs in the long loop, one at a time. It is not scored: long-step is a machine label.", "خطوة تشغيل طويل — يفتحها kun-long (dispatch/long.mjs) تحت قضية long، أي الهدف (المفتاح long-<repo>-<n>-s<k>). الأوسام: long-step مع وسمَي النوع والقسم. وتعمل في الحلقة الطويلة، واحدة في كل مرة. ولا تُحتسب نقاطها: long-step وسم آلي."),
        ],
        lines: [
          T("Both are opened by ensure.mjs, idempotent by --key, so the same step is never opened twice. --parent links it as a native GitHub sub-issue. If the link fails, the parent field in the kun block still names the parent, and the failure is logged, not raised. The kun block of a plan step reads parent, step, depends, lane, formula and repo.", "تفتحهما ensure.mjs، وهي متساوية الأثر بحسب --key فلا تُفتح الخطوة نفسها مرتين. ويربطها --parent كقضية فرعية أصلية في GitHub. وإن فشل الربط يبقى حقل parent في كتلة kun يسمّي الأب، ويُسجَّل الفشل ولا يُرفع. وتقرأ كتلة kun لخطوة الخطة: parent وstep وdepends وlane وformula وrepo."),
        ],
      },
      {
        head: T("A plan step, start to finish", "خطوة خطة من البداية إلى النهاية"),
        items: [
          T("Opened — in dependency order, so a step's depends names real issue numbers.", "تُفتح — بترتيب الاعتماديات، فتسمّي depends أرقام قضايا حقيقية."),
          T("Picked — by gabriel plan next: the lowest-numbered step that is open, not needs-owner, not running, not in review, and whose dependencies are all closed.", "تُختار — بـ gabriel plan next: أقل الخطوات رقماً التي تكون مفتوحة وليست needs-owner ولا قيد التشغيل ولا قيد المراجعة وكل اعتمادياتها مغلقة."),
          T("Run — labelled in-progress, run headless on its lane as job plan:<ref>. The task names the formula file and the department's rules, and tells the run to commit with Refs databayt/<repo>#<n> and to tick the step's Acceptance box only once the acceptance holds.", "تعمل — توسم in-progress وتعمل بلا واجهة على مسارها بالمهمة plan:<ref>. وتسمّي المهمة ملف الصيغة وقواعد القسم، وتطلب من التشغيل أن يودع بـ Refs databayt/<repo>#<n> وألا يؤشّر خانة القبول إلا حين يثبت القبول."),
          T("Evidence — a comment with the run's answer, then the lane, models, turns and cost. The commit that did the work names the step.", "الدليل — تعليق بإجابة التشغيل، ثم المسار والنماذج والأدوار والتكلفة. والإيداع الذي أنجز العمل يسمّي الخطوة."),
          T("Review — a finished run is labelled status:review. A run that did not finish stays open and unlabelled for the next try.", "المراجعة — يُوسم التشغيل المنتهي بـ status:review. والتشغيل غير المنتهي يبقى مفتوحاً بلا وسم للمحاولة التالية."),
          T("Accept — accept.mjs checks that every Acceptance box is ticked, that a commit on the default branch references the step (or there is a run receipt, or a closed machine child names it), and that the latest referencing commit's CI is green. Then it closes the step as completed with a verdict comment, or holds it and names what is missing.", "القبول — يتحقق accept.mjs أن كل خانات القبول مؤشَّرة، وأن إيداعاً في الفرع الافتراضي يشير إلى الخطوة (أو يوجد إيصال تشغيل، أو يسمّيها ابن آلي مغلق)، وأن CI لآخر إيداع يشير إليها أخضر. ثم يغلق الخطوة مكتملةً بتعليق حكم، أو يحجزها ويسمّي ما ينقص."),
          T("Parent — when the last step closes, the next maintain tick's plan sweep closes the parent.", "الأب — حين تُغلق آخر خطوة، يغلق plan sweep في نبضة الصيانة التالية الأب."),
        ],
      },
      {
        head: T("A long-run step", "خطوة تشغيل طويل"),
        items: [
          T("The long loop plans the goal into a Steps checklist on the long issue; a person may write it too.", "تخطّط الحلقة الطويلة الهدف في قائمة Steps على قضية long؛ ويجوز أن يكتبها شخص أيضاً."),
          T("Since kun 9ab4cbd each open step also gets a sub-issue, unless the run is private outside the private repo or a step's text fails the public guard. Then the run says so once and goes on with the checklist alone.", "ومنذ kun 9ab4cbd تحصل كل خطوة مفتوحة أيضاً على قضية فرعية، إلا إن كان التشغيل خاصاً خارج المستودع الخاص أو فشل نص الخطوة أمام الحارس العام. عندها يقول التشغيل ذلك مرة ويكمل بالقائمة وحدها."),
          T("Each attempt's evidence goes on the long issue and on the step's sub-issue. A pass ticks the checklist box (by text, so you may reorder or edit the list) and closes the sub-issue. A failure leaves it open with the failure note.", "يُكتب دليل كل محاولة على قضية long وعلى القضية الفرعية للخطوة. والنجاح يؤشّر خانة القائمة (بالنص، فيجوز لك إعادة ترتيب القائمة أو تعديلها) ويغلق القضية الفرعية. والفشل يتركها مفتوحة مع ملاحظة الفشل."),
          T("A free agent that fails a step twice gets one try on Claude (the build lane). A second failure stops the run so it can be resumed.", "والوكيل المجاني الذي يفشل في خطوة مرتين يحصل على محاولة واحدة على Claude (مسار البناء). والفشل الثاني يوقف التشغيل ليُستأنف."),
          T("When every box is ticked, the long issue closes with a summary and the commits since the start. The accept loop counts closed children with a machine label (dispatch, long, long-step, queue) as evidence for their parent; it never judges them itself.", "وحين تُؤشَّر كل الخانات تُغلق قضية long بملخص والإيداعات منذ البداية. وتعدّ حلقة القبول الأبناء المغلقين ذوي الوسم الآلي (dispatch وlong وlong-step وqueue) دليلاً لأبيهم؛ ولا تحكم عليهم هي نفسها."),
        ],
      },
      {
        head: T("In and out", "المدخل والمخرج"),
        items: [
          T("In — a validated plan from Gabriel, or a checklist from a long run.", "المدخل — خطة موثَّقة من جبريل، أو قائمة من تشغيل طويل."),
          T("Out, at the run — an evidence comment and a run row in ~/.claude/logs/runs.jsonl (job, lane, model, tokens, status and, since kun dd22792, why a run failed).", "المخرج عند التشغيل — تعليق دليل وصف تشغيل في ~/.claude/logs/runs.jsonl (المهمة والمسار والنموذج والرموز والحالة، ومنذ kun dd22792 سبب فشل التشغيل)."),
          T("Out, when the evidence holds — a closed step, a verdict comment, then a closed parent.", "المخرج حين يثبت الدليل — خطوة مغلقة وتعليق حكم ثم أب مغلق."),
        ],
      },
      {
        head: T("Status and open items", "الحال والمفتوح"),
        items: [
          T("gabriel score --days 30 — 2 order-steps opened, 2 closed, none open, no needs-owner waiting, no stuck plan.", "gabriel score --days 30 — فُتحت خطوتان وأُغلقتا، ولا شيء مفتوح، ولا needs-owner ينتظر، ولا خطة عالقة."),
          T("Run ledger — until dd22792 every failed run read 'claude exit 1'. The scheduled seek:ats job failed 182 times in 7 days at about 9 seconds each, and nothing said why. New rows carry the reason, for example 'claude exit 1: Credit balance is too low'.", "سجل التشغيل — حتى dd22792 كان كل تشغيل فاشل يُقرأ «claude exit 1». وفشلت مهمة seek:ats المجدولة 182 مرة في 7 أيام بنحو 9 ثوانٍ لكل مرة، ولم يقل شيء السبب. وتحمل الصفوف الجديدة السبب، مثل «claude exit 1: Credit balance is too low»."),
          T("Fixed — long-run steps were checklist lines, not issues (kun 9ab4cbd, #272); a failed run recorded no reason (kun dd22792); a plan step's Acceptance box was never ticked, so accept would hold every step (#272).", "أُصلح — كانت خطوات التشغيل الطويل أسطر قائمة لا قضايا (kun 9ab4cbd وkun#272)؛ ولم يسجَّل سبب للتشغيل الفاشل (kun dd22792)؛ ولم تكن خانة القبول لخطوة الخطة تُؤشَّر فكان القبول يحجز كل خطوة (kun#272)."),
          T("Open — the accept loop has no schedule; see the Ledger page. By design — every plan step is opened in public repos, after the public guard checks it.", "مفتوح — حلقة القبول بلا جدول؛ انظر صفحة السجل. بالتصميم — تُفتح كل خطوات الخطة في مستودعات عامة بعد أن يفحصها الحارس العام."),
        ],
      },
    ],
  },
  {
    id: "order-ledger",
    parent: "order",
    title: T("Ledger", "السجل"),
    eyebrow: station(7),
    lead: T(
      "The ledger closes the loop: accept closes an issue only when its evidence holds, score mints points for the person who did it, and learn teaches the gate new words and misroutes. Learning feeds back to the gate, which is the dashed arrow on the chain.",
      "يغلق السجل الحلقة: القبول لا يغلق قضية إلا حين يثبت دليلها، والاحتساب يمنح نقاطاً لمن أنجزها، والتعلّم يعلّم البوابة كلمات جديدة وتوجيهاً خاطئاً. ويعود التعلّم إلى البوابة، وهو السهم المتقطع في السلسلة.",
    ),
    facts: [
      { label: T("Accept", "القبول"), value: ".claude/scripts/accept.mjs" },
      { label: T("Learned vocabulary", "القاموس المتعلَّم"), value: "~/.kun/gate-vocab.json" },
      { label: T("Epic", "الملحمة"), value: EPIC },
    ],
    blocks: [
      {
        head: T("The parts", "الأجزاء"),
        items: [
          T("Accept — accept.mjs reads open status:review issues and recently closed ones; writes a verdict comment, the accepted label, the close and a proof line. Run by hand or from a session; not scheduled.", "القبول — يقرأ accept.mjs القضايا المفتوحة بوسم status:review والمغلقة حديثاً؛ ويكتب تعليق حكم ووسم accepted والإغلاق وسطر إثبات. يعمل يدوياً أو من جلسة؛ وليس مجدولاً."),
          T("Score — ledger.mjs reads closed issues with rate:, for: and holder:, and writes proof lines to ledger/<year>.jsonl with a Merkle root. Runs with accept.", "الاحتساب — يقرأ ledger.mjs القضايا المغلقة ذات rate: وfor: وholder: ويكتب أسطر إثبات في ledger/<year>.jsonl مع جذر Merkle. ويعمل مع القبول."),
          T("Prompt ledger — gate/ledger.rs writes each gate pass and its finish to ~/.kun/machine/prompts.jsonl, on every send in the app.", "سجل الطلبات — يكتب gate/ledger.rs كل مرور في البوابة ونهايته إلى ~/.kun/machine/prompts.jsonl عند كل إرسال في التطبيق."),
          T("Hub upload — gate/sync.rs and redact.rs send unsynced lines to kun's MachinePrompt table, credentials redacted, every minute while the app runs.", "الرفع إلى المركز — يرسل gate/sync.rs وredact.rs الأسطر غير المتزامنة إلى جدول MachinePrompt في كن مع حجب بيانات الاعتماد، كل دقيقة ما دام التطبيق يعمل."),
          T("Learn — learn-prompts.mjs reads history, the ledger and the packs and writes gate-vocab.json, every maintain tick since kun 21e63ed.", "التعلّم — يقرأ learn-prompts.mjs التاريخ والسجل والحزم ويكتب gate-vocab.json، في كل نبضة صيانة منذ kun 21e63ed."),
          T("Findings — the prompts detector in improve.mjs: new phrase weights are SAFE, each new misroute rule is DECIDE. Every maintain tick.", "الملاحظات — كاشف prompts في improve.mjs: أوزان العبارات الجديدة SAFE، وكل قاعدة توجيه خاطئ جديدة DECIDE. في كل نبضة صيانة."),
          T("Scorecard — gabriel.mjs score reads everything and writes nothing: read-only, zero tokens, on request.", "لوحة النتائج — يقرأ gabriel.mjs score كل شيء ولا يكتب شيئاً: للقراءة فقط وبلا رموز، عند الطلب."),
        ],
      },
      {
        head: T("Accept", "القبول"),
        lines: [
          T("accept.mjs judges every open status:review issue across databayt. It also judges issues closed as completed by a Closes commit since accept.score_from (2026-12-06) that carry no verdict; those are reopened first.", "يحكم accept.mjs على كل قضية مفتوحة بوسم status:review في databayt. ويحكم أيضاً على القضايا التي أغلقها إيداع Closes كمكتملة منذ accept.score_from (2026-12-06) ولا حكم عليها؛ وتُعاد فتحها أولاً."),
        ],
        items: [
          T("a — the Acceptance checklist has at least one item, and every item is ticked.", "أ — قائمة القبول فيها بند واحد على الأقل، وكل البنود مؤشَّرة."),
          T("b — a commit on the default branch references the issue, or a run receipt comment carries artifacts, or a closed dispatch, long, long-step or queue child names it as its parent.", "ب — إيداع في الفرع الافتراضي يشير إلى القضية، أو تعليق إيصال تشغيل يحمل مخرجات، أو ابن مغلق من dispatch أو long أو long-step أو queue يسمّيها أباً."),
          T("c — when a commit exists, the latest referencing commit's statuses and check runs are green.", "ج — حين يوجد إيداع، تكون حالات آخر إيداع يشير إليها وفحوصه خضراء."),
          T("Everything holds: PASS — a verdict comment, the accepted label, and a close as completed. Anything missing: HOLD, with the missing piece named. Machine issues are never judged themselves; they credit their parent. An open challenge label makes an issue wait.", "كل شيء ثابت: PASS — تعليق حكم ووسم accepted وإغلاق كمكتملة. وإن نقص شيء: HOLD مع تسمية ما ينقص. والقضايا الآلية لا يُحكم عليها هي نفسها؛ بل تنسب الفضل لأبيها. ووسم challenge مفتوح يجعل القضية تنتظر."),
        ],
      },
      {
        head: T("Score", "الاحتساب"),
        lines: [
          T("An accepted issue mints its rate (1, 2, 3, 5 or 8; the type sets the default) for the person in its for: label. Points mint after the 48-hour challenge window, or at once when the department lead labels it accepted-by. ledger.mjs proof --write appends a hash-chained line to ledger/<year>.jsonl. Issues with a machine label never score.", "تمنح القضية المقبولة قيمتها (1 أو 2 أو 3 أو 5 أو 8؛ ويحدد النوع القيمة الافتراضية) للشخص في وسم for:. وتُمنح النقاط بعد نافذة التحدي البالغة 48 ساعة، أو فوراً حين يسمها قائد القسم بـ accepted-by. ويضيف ledger.mjs proof --write سطراً متسلسل التجزئة إلى ledger/<year>.jsonl. والقضايا ذات الوسم الآلي لا تُحتسب أبداً."),
        ],
      },
      {
        head: T("Learn", "التعلّم"),
        lines: [T("learn-prompts.mjs costs zero tokens and makes no network call. A prompt that matches a secret pattern is dropped before anything is counted, and the finished file is scanned again before it is written.", "لا يكلّف learn-prompts.mjs أي رموز ولا يستدعي الشبكة. والطلب الذي يطابق نمط سرّ يُسقَط قبل أن يُحتسب شيء، ويُفحص الملف النهائي مرة أخرى قبل كتابته.")],
        items: [
          T("phrases — multi-session phrases whose prompts land in one department.", "phrases — عبارات متعددة الجلسات تقع طلباتها في قسم واحد."),
          T("dictionary — typo and fix: a rare token near a frequent one (length 4 or more, ratio 10 or more).", "dictionary — خطأ وتصحيحه: رمز نادر قرب رمز شائع (الطول 4 فأكثر، والنسبة 10 فأكثر)."),
          T("misroutes — from the app's ledger only: the same text re-sent within 10 minutes to another department.", "misroutes — من سجل التطبيق فقط: النص نفسه أُعيد إرساله خلال 10 دقائق إلى قسم آخر."),
          T("intents and hotwords — frequent redacted first lines, and the words voice should listen for.", "intents وhotwords — الأسطر الأولى المتكررة بعد الحجب، والكلمات التي يجب أن يصغي إليها الصوت."),
          T("Who reads it — the app's gate (gate/vocab.rs, cached by file time) and the terminal router resolve.mjs. In the gate a multi-word phrase adds its weight, a single learned word adds at most 3, and a misroute phrase takes 3 from the department it wrongly went to.", "من يقرؤه — بوابة التطبيق (gate/vocab.rs، مخزَّن بحسب وقت الملف) وموجّه الطرفية resolve.mjs. وفي البوابة تضيف العبارة متعددة الكلمات وزنها، وتضيف الكلمة المتعلَّمة المفردة 3 كحد أقصى، وتأخذ عبارة التوجيه الخاطئ 3 من القسم الذي ذهبت إليه خطأً."),
          T("The human gate on misroutes — the maintain tick runs learn-prompts with --keep-misroutes, which refreshes everything but carries misroute rules over unchanged. improve.mjs files each new one as a DECIDE finding. Approving it means one run of learn-prompts without the flag. A routing rule never changes without a person.", "بوابة الإنسان على التوجيه الخاطئ — تشغّل نبضة الصيانة learn-prompts مع --keep-misroutes الذي يحدّث كل شيء لكنه ينقل قواعد التوجيه الخاطئ دون تغيير. ويسجّل improve.mjs كل قاعدة جديدة كملاحظة DECIDE. والموافقة عليها تعني تشغيلاً واحداً لـ learn-prompts دون الراية. ولا تتغير قاعدة توجيه دون شخص."),
        ],
      },
      {
        head: T("The scorecard", "لوحة النتائج"),
        lines: [T("Run gabriel.mjs score with --days N or --json. It has four sections.", "شغّل gabriel.mjs score مع --days N أو --json. وفيها أربعة أقسام.")],
        items: [
          T("DOORS — asks per door: chat and voice (with a department), terminal (with a lane), Hermes and issue (finished).", "DOORS — الطلبات لكل باب: المحادثة والصوت (بقسم)، والطرفية (بمسار)، وHermes والقضية (المنتهية)."),
          T("GATE — messages, picked %, formula %, sub %, refined %, fallback %, outcome, median time, by department. Target: picked 80% or more.", "GATE — الرسائل ونسب الاختيار والصيغة والقسم الفرعي والتنقيح والرجوع، والنتيجة والوقت الوسيط، لكل قسم. الهدف: الاختيار 80% فأكثر."),
          T("RUNS — chain (a person's ask) apart from jobs (scheduled), with the worst jobs named; lanes; tokens; Fable runs. Targets: chain failure 10% or less, Fable runs 0.", "RUNS — السلسلة (طلب شخص) منفصلة عن المهام (المجدولة) مع تسمية أسوأ المهام؛ والمسارات؛ والرموز؛ وتشغيلات Fable. الهدفان: فشل السلسلة 10% فأقل، وتشغيلات Fable صفر."),
          T("STEPS — order-steps opened, closed, open, in progress, in review; needs-owner waiting and the oldest; stuck plans. Target: owner wait 48 hours or less.", "STEPS — الخطوات المفتوحة والمغلقة والمفتوحة حالياً وقيد التنفيذ وقيد المراجعة؛ وneeds-owner المنتظرة وأقدمها؛ والخطط العالقة. الهدف: انتظار المالك 48 ساعة فأقل."),
        ],
      },
      {
        head: T("Status today, 2026-12-05", "الحال اليوم، 2026-12-05"),
        items: [
          T("DOORS — chat 12 (department 100%), voice 0, terminal 241 (lane 74.3%, repo 43.2%), hermes 0, issue 0.", "DOORS — محادثة 12 (قسم 100%)، وصوت 0، وطرفية 241 (مسار 74.3% ومستودع 43.2%)، وhermes 0، وقضية 0."),
          T("GATE — 12 messages, picked 100%, formula 8.3%, sub 0%, refined 91.7%.", "GATE — 12 رسالة، اختيار 100%، صيغة 8.3%، قسم فرعي 0%، تنقيح 91.7%."),
          T("RUNS — chain 1, fail 0%; jobs 307, fail 60.3%, of which seek:ats failed 182 of 182; Fable runs 17.", "RUNS — سلسلة 1، فشل 0%؛ ومهام 307، فشل 60.3%، منها seek:ats فشلت 182 من 182؛ وتشغيلات Fable 17."),
          T("STEPS — 2 opened, 2 closed, none waiting, no stuck plan.", "STEPS — فُتحت 2 وأُغلقت 2، ولا شيء ينتظر، ولا خطة عالقة."),
          T("Learning — a first refresh with the tick's command: 2,593 phrases, 1,680 typo fixes, 81 intents, 200 hotwords, 0 misroutes, from 15,128 terminal prompts and 12 app prompts. The Fable runs are seek:tailor and jobs:facts, which ask for sonnet and are answered by Fable (kun#260).", "التعلّم — أول تحديث بأمر النبضة: 2,593 عبارة و1,680 تصحيح أخطاء و81 نيّة و200 كلمة صوتية و0 توجيه خاطئ، من 15,128 طلب طرفية و12 طلب تطبيق. وتشغيلات Fable هي seek:tailor وjobs:facts، تطلبان sonnet ويجيب عنهما Fable (kun#260)."),
        ],
      },
      {
        head: T("Open and fixed", "المفتوح والمُصلَح"),
        items: [
          T("Fixed — learning ran only by hand (kun 21e63ed, #253): it now runs every maintain tick, with misroutes behind the DECIDE gate. One broken cron job made the chain read 60% failing: chain runs and jobs are now scored apart. The scorecard could not see the terminal, Hermes or the issue door (kun#269).", "أُصلح — كان التعلّم يعمل يدوياً فقط (kun 21e63ed وkun#253): يعمل الآن في كل نبضة صيانة مع التوجيه الخاطئ خلف بوابة DECIDE. وكانت مهمة cron معطلة واحدة تجعل السلسلة تبدو فاشلة بنسبة 60%: تُحتسب الآن تشغيلات السلسلة والمهام منفصلة. ولم تكن لوحة النتائج ترى الطرفية ولا Hermes ولا باب القضية (kun#269)."),
          T("Filed — seek:ats fails every run (kun#273; the next run will say why), and Fable answers two scheduled jobs that ask for sonnet (kun#260).", "مرفوع — seek:ats تفشل في كل تشغيل (kun#273؛ وسيقول التشغيل التالي السبب)، وFable يجيب عن مهمتين مجدولتين تطلبان sonnet (kun#260)."),
          T("Open — the accept loop is not scheduled, so steps and issues wait in review until someone runs it. Accept closes issues and writes proof lines, so scheduling it (in the maintain tick, owner Mac only) needs the owner's yes. Proposed on kun#253.", "مفتوح — حلقة القبول غير مجدولة، فتنتظر الخطوات والقضايا في المراجعة حتى يشغّلها أحد. ويغلق القبول قضايا ويكتب أسطر إثبات، فجدولته (في نبضة الصيانة، على حاسوب المالك فقط) تحتاج موافقة المالك. مقترح في kun#253."),
          T("Check — gabriel score for the scorecard, accept --dry-run for what accept would do now, learn-prompts --dry-run --stats for what learning would write. All read-only.", "افحص — gabriel score للوحة النتائج، وaccept --dry-run لما سيفعله القبول الآن، وlearn-prompts --dry-run --stats لما سيكتبه التعلّم. وكلها للقراءة فقط."),
        ],
      },
    ],
  },
]
