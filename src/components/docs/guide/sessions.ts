// docs/guide/sessions: the Sessions folder: a new chat, who answers it, and picking an old chat back up.
// Written from menu/tools.tsx, chat/target-pure.ts, chat/composer-target.tsx, chat/class.rs (private_allowed) and sessions/.
import type { Page } from "../config.ts"
import { B, C, S, T } from "../stations/helpers.ts"

const SESSIONS_PAGE: Page = {
  id: "sessions",
  title: T("Sessions", "الجلسات"),
  lead: T("Every chat you start is kept, and you can come back to it.", "كل محادثة تبدؤها تُحفظ، وتستطيع العودة إليها."),
  blocks: [
    {
      head: T("Inside Sessions", "داخل الجلسات"),
      cards: [
        C("sessions-new-chat", "MessageSquare", "Start from a blank box.", "ابدأ من مربع فارغ."),
        C("chat", "Bot", "Which one answers first.", "من يجيب أولاً."),
        C("sessions-pick-up", "Play", "Find an old chat and carry on.", "ابحث عن محادثة قديمة وتابعها."),
      ],
    },
  ],
}

const NEW_CHAT_PAGE: Page = {
  id: "sessions-new-chat",
  parent: "sessions",
  title: T("New chat", "محادثة جديدة"),
  lead: T("New chat clears the home box, so the next message starts a fresh session.", "«محادثة جديدة» تفرّغ مربع الشاشة الرئيسية، فتبدأ الرسالة التالية جلسة جديدة."),
  blocks: [
    {
      head: T("Start a fresh chat", "ابدأ محادثة جديدة"),
      flow: [
        S("start", "Press the pen icon, or New chat on a small screen", "اضغط أيقونة القلم، أو «محادثة جديدة» في الشاشة الصغيرة"),
        S("ask", "Is a run still going?", "هل هناك تشغيل جارٍ؟", undefined, undefined, [
          B("yes", "نعم", [S("step", "Nothing happens. Wait, or press Stop, then press the pen again", "لا يحدث شيء. انتظر أو اضغط «إيقاف»، ثم اضغط القلم من جديد")]),
          B("no", "لا", [S("step", "The home box is cleared", "يُفرَّغ مربع الشاشة الرئيسية")]),
        ]),
        S("step", "Write what you want in the box (it says Ask Kun) and press Enter", "اكتب ما تريد في المربع (مكتوب فيه «اسأل كن») واضغط Enter"),
        S("end", "The chat is saved by itself and appears under Sessions", "تُحفظ المحادثة وحدها وتظهر في الجلسات"),
      ],
    },
    {
      head: T("Good to know", "جيد أن تعرف"),
      items: [
        T("Deleting the chat you are in also opens a new one.", "حذف المحادثة التي أنت فيها يفتح محادثة جديدة أيضاً."),
        T("Chats run inside the Kun app only.", "تعمل المحادثات داخل تطبيق كن فقط."),
      ],
    },
  ],
}

const CHAT_PAGE: Page = {
  id: "chat",
  parent: "sessions",
  title: T("Who answers", "الوكلاء والنماذج"),
    heading: T("Agents and models", "الوكلاء والنماذج"),
  lead: T("One chat box, many targets. You pick who answers.", "مربع محادثة واحد وأهداف كثيرة. وأنت تختار من يجيب."),
  blocks: [
    {
      head: T("Pick one and send", "اختر وأرسل"),
      flow: [
        S("start", "Press Send to in the chat toolbar", "اضغط «أرسل إلى» في شريط أدوات المحادثة"),
        S("step", "Choose Kun, a code agent or a chat model", "اختر كُن أو وكيل برمجة أو نموذج محادثة"),
        S("end", "Write and send. Your choice is kept for the next chats", "اكتب وأرسل. ويبقى اختيارك للمحادثات التالية"),
      ],
    },
    {
      head: T("The target picker", "منتقي الهدف"),
      items: [
        T("Kun: the organization's own agent, with its keywords and skills. This is the default.", "كُن: وكيل المنظمة نفسها بكلماتها ومهاراتها. وهو الافتراضي."),
        T("Code agents: Claude Code, Codex, Antigravity, opencode and Hermes. Only the ones installed on this computer are listed.", "وكلاء البرمجة: Claude Code وCodex وAntigravity وopencode وHermes. لا يظهر إلا المثبّت منها على هذا الحاسوب."),
        T("Chat models: the chat sites kun lists as seats, such as ChatGPT, DeepSeek, GLM and Gemini, through the seat you are signed in to.", "نماذج المحادثة: مواقع المحادثة التي يعرضها kun كمقاعد، مثل ChatGPT وDeepSeek وGLM وGemini، عبر المقعد الذي سجّلت الدخول إليه."),
      ],
    },
    {
      head: T("Limits", "الحدود"),
      items: [
        T("Starting a message with Ask Codex to … or «اطلب من codex …» sends it to that agent.", "بدء الرسالة بـ Ask Codex to … أو «اطلب من codex …» يرسلها إلى ذلك الوكيل."),
        T("Private work (client data) runs only on Claude Code with your own sign-in, never on a chat model.", "العمل الخاص (بيانات العملاء) يعمل على Claude Code بتسجيل دخولك فقط، ولا يعمل على نموذج محادثة."),
        T("From a code agent's page in Terminal, Chat with it picks that agent here.", "من صفحة وكيل برمجة في الطرفية، يختاره «تحدّث معه» هنا."),
      ],
    },
  ],
}

const PICK_UP_PAGE: Page = {
  id: "sessions-pick-up",
  parent: "sessions",
  title: T("Pick up a chat", "استئناف محادثة"),
  lead: T("Sessions lists your chats, and a press on Resume reopens one where you left it.", "تعرض الجلسات محادثاتك، و«استئناف» يعيد فتح واحدة من حيث تركتها."),
  blocks: [
    {
      head: T("Find and resume", "ابحث واستأنف"),
      flow: [
        S("start", "Open Sessions", "افتح الجلسات"),
        S("ask", "Do you remember the title?", "هل تذكر العنوان؟", undefined, undefined, [
          B("yes", "نعم", [S("step", "Type it in Search sessions", "اكتبه في «ابحث في الجلسات»")]),
          B("no", "لا", [S("step", "Group by Block, Department or Day, or filter by repo", "جمّع حسب الكتلة أو القسم أو اليوم، أو صفِّ حسب المستودع")]),
        ]),
        S("end", "Press the play icon (Resume). The chat opens with its messages", "اضغط أيقونة التشغيل (استئناف). تفتح المحادثة برسائلها"),
      ],
    },
    {
      head: T("On each row", "على كل صف"),
      items: [
        T("Rename changes the title. Delete asks once, then Delete or Keep.", "«إعادة تسمية» تغيّر العنوان. و«حذف» يسأل مرة، ثم «احذف» أو «أبقِ»."),
        T("Move to block files the chat under another block of its repo.", "«انقل إلى كتلة» يضع المحادثة تحت كتلة أخرى من مستودعها."),
        T("Resume all, at the top of a group, asks to continue every chat of the group in the background. Stop ends it.", "«استئناف الكل» في رأس المجموعة يطلب متابعة كل محادثات المجموعة في الخلفية. و«إيقاف» ينهيه."),
      ],
    },
    {
      head: T("Good to know", "جيد أن تعرف"),
      items: [
        T("The day groups are Today, Yesterday, Previous 7 days and Older.", "مجموعات الأيام: اليوم وأمس وآخر ٧ أيام وأقدم."),
        T("Sessions started in the terminal show as From the terminal and open in the chat too.", "الجلسات التي بدأت في الطرفية تظهر باسم «من الطرفية» وتفتح في المحادثة أيضاً."),
      ],
    },
  ],
}

export const SESSIONS: Page[] = [SESSIONS_PAGE, NEW_CHAT_PAGE, CHAT_PAGE, PICK_UP_PAGE]
