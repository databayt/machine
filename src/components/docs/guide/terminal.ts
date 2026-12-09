// docs/guide/terminal: the Terminal folder: the code agents and the Brainstorm chat seats, both on one page.
// Written from terminal/content.tsx, terminal/worker.tsx, terminal/config.ts, agents/ and brainstorm/. Inside the app only.
import type { Page } from "../config.ts"
import { B, C, S, T } from "../stations/helpers.ts"

const TERMINAL_PAGE: Page = {
  id: "terminal",
  title: T("Terminal", "الطرفية"),
  lead: T("A terminal for the code agents, and the chat sites for brainstorming, both inside the app.", "طرفية لوكلاء البرمجة، ومواقع المحادثة للعصف الذهني، وكلاهما داخل التطبيق."),
  blocks: [
    {
      head: T("Inside Terminal", "داخل الطرفية"),
      cards: [
        C("terminal-agents", "terminal", "Open Claude Code and the others in a terminal.", "افتح Claude Code وغيره في طرفية."),
        C("terminal-seats", "MessagesSquare", "Brainstorm on a chat site, then send it on.", "اعصف ذهنياً في موقع محادثة ثم أرسله."),
      ],
    },
    {
      head: T("Good to know", "جيد أن تعرف"),
      items: [
        T("Terminal exists only inside the app. In a browser it asks you to open the app.", "الطرفية موجودة داخل التطبيق فقط. وفي المتصفح تطلب منك فتح التطبيق."),
      ],
    },
  ],
}

const AGENTS_PAGE: Page = {
  id: "terminal-agents",
  parent: "terminal",
  title: T("Code agents", "وكلاء البرمجة"),
  lead: T("Each code agent is a card. Press one to open it in a terminal.", "كل وكيل برمجة بطاقة. اضغط واحدة لتفتحه في طرفية."),
  blocks: [
    {
      head: T("From a card to a terminal", "من البطاقة إلى الطرفية"),
      flow: [
        S("start", "Open Terminal and press an agent's card", "افتح الطرفية واضغط بطاقة وكيل"),
        S("ask", "Does the card's coloured dot show a problem?", "هل تُظهر النقطة الملوّنة على البطاقة مشكلة؟", undefined, undefined, [
          B("yes", "نعم", [S("end", "Setup opens on the first missing step. Fix it, then come back", "يفتح الإعداد على أول خطوة ناقصة. أصلحها ثم عد")]),
          B("no", "لا", [S("step", "Its page opens. Press Open terminal (off if not installed)", "تفتح صفحته. اضغط «افتح طرفية» (معطّلة إن لم يكن مثبّتاً)")]),
        ]),
        S("end", "The terminal opens full screen. Esc leaves it, unless you are typing in the terminal", "تفتح الطرفية بملء الشاشة. ويخرجك Esc منها، إلا إن كنت تكتب داخل الطرفية"),
      ],
    },
    {
      head: T("On the page", "في الصفحة"),
      items: [
        T("The cards are Claude Code, Codex, Antigravity, opencode, Hermes and a free Claude Code lane. kun sets the list.", "البطاقات: Claude Code وCodex وAntigravity وopencode وHermes ومسار Claude Code مجاني. وkun هو من يحدد القائمة."),
        T("An installed card shows the agent's one-letter command: c, x, a, o, h or f.", "تعرض البطاقة المثبّتة أمر الوكيل ذا الحرف الواحد: c أو x أو a أو o أو h أو f."),
        T("Chat with it sends you to the chat with this agent as the target.", "«تحدّث معه» ينقلك إلى المحادثة والوكيل هدفها."),
        T("Open terminals and Recent chats list what this agent already has. A terminal opened from a chat links back to it.", "«الطرفيات المفتوحة» و«المحادثات الأخيرة» تعرضان ما لدى هذا الوكيل بالفعل. والطرفية المفتوحة من محادثة تعود إليها برابط."),
      ],
    },
    {
      head: T("In the terminal", "في الطرفية"),
      items: [
        T("The plus icon is New session. Its arrow offers Local, a plain shell, or any agent.", "أيقونة الزائد هي «جلسة جديدة». وسهمها يعرض «محلي»، وهو سطر أوامر عادي، أو أي وكيل."),
        T("Each session is a tab. Double-click one, or right-click for Rename. The x closes it.", "كل جلسة تبويب. اضغط على واحد ضغطاً مزدوجاً، أو بالزر الأيمن لـ«إعادة تسمية». والعلامة x تغلقه."),
        T("Full screen and Back switch the size. Sessions keep running when you leave the page.", "«ملء الشاشة» و«رجوع» يبدّلان الحجم. وتبقى الجلسات تعمل حين تغادر الصفحة."),
      ],
    },
    {
      head: T("Limits", "الحدود"),
      items: [
        T("Most agents run without permission prompts. Hermes asks before it acts.", "معظم الوكلاء يعملون دون أسئلة أذونات. أما Hermes فيسأل قبل أن ينفّذ."),
        T("Settings, then Agents, switches each one-letter command on or off in your own terminal.", "الإعدادات ثم الوكلاء تفعّل أو تُطفئ كل أمر بحرف واحد في طرفيتك."),
      ],
    },
  ],
}

const SEATS_PAGE: Page = {
  id: "terminal-seats",
  parent: "terminal",
  title: T("Chat seats", "مقاعد المحادثة"),
  lead: T("Brainstorm on a chat site that opens inside the app, then send the talk to the next step.", "اعصف ذهنياً في موقع محادثة يفتح داخل التطبيق، ثم أرسل الحديث إلى الخطوة التالية."),
  blocks: [
    {
      head: T("From a seat to the work", "من المقعد إلى العمل"),
      flow: [
        S("start", "On Terminal, press a seat. Brainstorm opens its site", "في الطرفية اضغط مقعداً. يفتح «العصف الذهني» موقعه"),
        S("step", "Sign in once. It stays signed in", "سجّل الدخول مرة واحدة. ويبقى الدخول محفوظاً"),
        S("step", "Talk on the site as you normally would", "تحدّث في الموقع كما تفعل عادة"),
        S("ask", "Does the talk lead to work?", "هل يقود الحديث إلى عمل؟", undefined, undefined, [
          B("no", "لا", [S("end", "Press Back. The seat stays as it was", "اضغط «رجوع». يبقى المقعد كما كان")]),
          B("yes", "نعم", [S("end", "Press Send on and choose where the talk goes", "اضغط «أرسل إلى الخطوة التالية» واختر وجهة الحديث")]),
        ]),
      ],
    },
    {
      head: T("Where it can go", "إلى أين يذهب"),
      items: [
        T("New idea: a prompt to capture it as a GitHub issue.", "فكرة جديدة: طلب يحوّلها إلى مهمة في GitHub."),
        T("To a task: pick one of your open tasks, and the talk is attached to it.", "إلى مهمة: اختر إحدى مهامك المفتوحة فيُرفق الحديث بها."),
        T("Into a chat: the home chat opens with the talk as context.", "إلى محادثة: تفتح المحادثة الرئيسية والحديث سياقها."),
        T("Continue in…: a code agent starts a new terminal that reads the talk from a file. This chat stays here.", "تابِع في…: يبدأ وكيل برمجة طرفية جديدة تقرأ الحديث من ملف. وتبقى هذه المحادثة هنا."),
      ],
    },
    {
      head: T("Limits", "الحدود"),
      items: [
        T("The seat list comes from kun. With none, the page says to update the kun checkout.", "قائمة المقاعد من kun. وإن لم توجد، تطلب الصفحة تحديث نسخة kun."),
        T("When a site reaches its limit, the page says Limit reached.", "حين يبلغ الموقع حدّه تقول الصفحة «بلغتَ الحد»."),
        T("Nothing to send yet appears when the talk is empty.", "تظهر «لا شيء لإرساله بعد» حين يكون الحديث فارغاً."),
        T("Keep client data out of a seat: private work runs only on Claude Code.", "أبقِ بيانات العملاء خارج المقعد: العمل الخاص يعمل على Claude Code فقط."),
      ],
    },
  ],
}

export const TERMINAL: Page[] = [TERMINAL_PAGE, AGENTS_PAGE, SEATS_PAGE]
