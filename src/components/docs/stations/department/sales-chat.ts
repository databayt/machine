// docs/stations/department/sales-chat: the Sales folder's Chat part with its ready requests.
import type { Page } from "../../config.ts"
import { B, C, part, ready, S, T } from "../helpers.ts"
import { ID } from "./sales-id.ts"

export const SALES_CHAT: Page[] = [
  {
    id: `${ID}-chat`,
    parent: ID,
    title: T("Chat", "المحادثات"),
    lead: T("Chat turns a reply into a qualified conversation: it logs every reply, lists who waits for a person, qualifies against the gates, and hands a chat to a person or back.", "هذا الجزء يحوّل الرد إلى محادثة مؤهَّلة: يسجّل كل رد، ويسرد من ينتظر شخصاً، ويؤهّل على البوابات، ويسلّم المحادثة لشخص أو يعيدها."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-chat-waiting`, "MessagesSquare", "The chats waiting for a person, longest first.", "المحادثات التي تنتظر شخصاً، الأطول انتظاراً أولاً."),
          C(`${ID}-chat-reply`, "MessageSquareReply", "Record a reply in the CRM.", "سجّل رداً في الـ CRM."),
          C(`${ID}-chat-qualify`, "ListChecks", "What the school told us, and what is still missing.", "ما أخبرتنا به المدرسة، وما زال ناقصاً."),
          C(`${ID}-chat-takeover`, "Users", "Take a chat over, or give it back.", "استلم محادثة أو أعدها."),
        ],
      },
      ...part({
        owns: [
          T("Every reply, from its arrival until it is qualified.", "كل رد، من وصوله حتى تأهيله."),
          T("Who answers a chat: the agent or a person.", "من يجيب المحادثة: الوكيل أو شخص."),
          T("The gate record of each conversation.", "سجل البوابات لكل محادثة."),
        ],
        not: [
          T("A conversation from the moment the school asks for a price: Deals.", "المحادثة من لحظة سؤال المدرسة عن السعر: الصفقات."),
          T("A school that already pays and has a problem: the Desk, in Support.", "مدرسة تدفع ولديها مشكلة: المكتب، في الدعم."),
          T("Choosing who is messaged next: Outreach.", "اختيار من يُراسَل بعد ذلك: التواصل."),
        ],
        numbers: [
          T("The result: qualified ÷ replied.", "النتيجة: المؤهَّل ÷ من ردّ."),
          T("The lead: first-response time.", "المؤشر السابق: زمن أول رد."),
        ],
        runs: [T("Daily: the conversations waiting for a person (the Replies job).", "يومياً: المحادثات التي تنتظر شخصاً (مهمة الردود).")],
        menu: [T("Hogwarts: Chats.", "هوغورتس: المحادثات.")],
      }),
      { head: T("Where it works", "أين يعمل"), items: [T("Repo: hogwarts.", "المستودع: hogwarts.")] },
    ],
  },
  ready(ID + "-chat", "waiting", T("Chats waiting", "محادثات تنتظر"), T("For answering each reply before the school goes cold. It only reads.", "لتجيب كل رد قبل أن تبرد المدرسة. يقرأ فقط."), {
    flow: [
      S("start", "You ask which chats are waiting", "تسأل أي المحادثات تنتظر"),
      S("step", "It reads the daily list and the live chats", "يقرأ القائمة اليومية والمحادثات الحية"),
      S("step", "It keeps those waiting for a person: an unanswered reply, a price or date question, a later touch drafted", "يُبقي ما ينتظر شخصاً: رد بلا جواب، سؤال سعر أو موعد، محاولة لاحقة مصاغة"),
      S("end", "You get a numbered table, longest wait first, and the next move for the oldest", "يصلك جدول مرقّم، الأطول انتظاراً أولاً، والخطوة التالية لأقدمها"),
    ],
    say: [T("“Chats waiting”", "«محادثات تنتظر»"), T("“Conversations waiting for a person”", "«المحادثات التي تنتظر شخصاً»")],
    needs: [T("How many, if not ten.", "كم محادثة، إن لم تكن عشراً.")],
    rules: [
      T("A reply unanswered for more than two days comes first: it is the cheapest sale lost.", "الرد الذي بقي بلا جواب أكثر من يومين يأتي أولاً: هو أرخص بيع يضيع."),
      T("It answers nothing and changes nobody's chat. Taking over is its own request.", "لا يجيب شيئاً ولا يغيّر من يمسك المحادثة. والاستلام طلب مستقل."),
      T("Payment rows go to Payments.", "صفوف الدفعات تذهب إلى التحصيل."),
    ],
  }),
  ready(ID + "-chat", "reply", T("Log a reply", "سجّل رداً"), T("For a school that answered. Nothing about it should live only in the chat.", "لمدرسة أجابت. لا ينبغي أن يبقى شيء منه في المحادثة وحدها."), {
    flow: [
      S("start", "You give the school's record and what it said", "تعطي سجل المدرسة وما قالته"),
      S("step", "It shows what it would write, before writing", "يعرض ما سيكتبه قبل أن يكتب"),
      S("step", "It writes the reply, its date and its channel in the CRM", "يكتب الرد وتاريخه وقناته في الـ CRM"),
      S("step", "It sets the next step with a date, within two days", "يضع الخطوة التالية بتاريخ، خلال يومين"),
      S("end", "You get one line, and a draft answer marked not sent", "يصلك سطر واحد، وجواب مصاغ لم يُرسل"),
    ],
    say: [T("“The school replied”", "«ردّت المدرسة»"), T("“Log the reply”", "«سجّل الرد»")],
    needs: [T("The CRM record of the school.", "سجل المدرسة في الـ CRM."), T("The channel and what the school said.", "القناة وما قالته المدرسة.")],
    rules: [
      T("The stage moves up only when the reply supports it. Otherwise it stays, with the reason.", "تتقدم المرحلة فقط إذا أيّدها الرد. وإلا بقيت كما هي مع السبب."),
      T("A reply pauses the schedule of touches.", "الرد يوقف جدول المحاولات."),
      T("The note holds no contact details or personal data.", "الملاحظة لا تحمل بيانات اتصال ولا بيانات شخصية."),
      T("It never answers the school. The answer is a draft for you.", "لا يجيب المدرسة أبداً. الجواب مسودة لك."),
    ],
  }),
  ready(ID + "-chat", "qualify", T("Qualify a conversation", "أهّل المحادثة"), T("For the whole conversation so far, not one reply. It drafts and sends nothing.", "للمحادثة كلها حتى الآن، لا لرد واحد. يصيغ ولا يرسل شيئاً."), {
    flow: [
      S("start", "You give the school's CRM record", "تعطي سجل المدرسة في الـ CRM"),
      S("step", "It reads the whole chat and the record", "يقرأ المحادثة كلها والسجل"),
      S("step", "It marks each fact known or missing: who decides, students, country, curriculum, system, term start, channel", "يعلّم كل معلومة معروفة أو ناقصة: من يقرر، الطلاب، البلد، المنهج، النظام، بداية الفصل، القناة"),
      S("step", "It names the gate now and the gate it would move to", "يسمّي البوابة الآن والبوابة التي سينتقل إليها"),
      S("end", "You get the one question to ask, Arabic first, marked not sent", "يصلك السؤال الواحد الذي يُطرح، بالعربية أولاً، معلَّماً بأنه لم يُرسل"),
    ],
    say: [T("“Qualify this conversation”", "«أهّل المحادثة»"), T("“What is missing to qualify the school?”", "«ما الناقص لتأهيل المدرسة؟»")],
    needs: [T("The CRM record of the school.", "سجل المدرسة في الـ CRM.")],
    rules: [
      T("A fact is known only when the school said it. An inference is marked as one.", "المعلومة معروفة فقط إذا قالتها المدرسة. والاستنتاج يُعلَّم أنه استنتاج."),
      T("One question per message.", "سؤال واحد في كل رسالة."),
      T("The gate moves, and the question goes, only after your yes.", "لا تتحرك البوابة ولا يخرج السؤال إلا بعد موافقتك."),
    ],
  }),
  ready(ID + "-chat", "takeover", T("Take over a chat", "استلم محادثة"), T("For answering a school yourself instead of the agent, and handing it back.", "لتجيب مدرسة بنفسك بدل الوكيل، ثم تعيدها."), {
    flow: [
      S("start", "You give the school's CRM record and say take over or give back", "تعطي سجل المدرسة وتقول استلم أو أعد"),
      S("step", "It reads the chat and tells you where it stands", "يقرأ المحادثة ويخبرك أين وصلت"),
      S("ask", "Do you say yes, here in this conversation?", "هل تقول نعم، هنا في هذه المحادثة؟", undefined, undefined, [
        B("no", "لا", [S("end", "Nothing changes. The same side keeps answering.", "لا يتغير شيء. يبقى الجواب عند من كان.")]),
        B("yes", "نعم", [S("step", "A person answers from now on, or the agent again", "يجيب شخص من الآن، أو يعود الوكيل")]),
      ]),
      S("end", "You get who answers now and the next step with its date", "يصلك من يجيب الآن والخطوة التالية بتاريخها"),
    ],
    say: [T("“Take over the chat”", "«استلم المحادثة»"), T("“Give the chat back”", "«أعد المحادثة»")],
    needs: [T("The CRM record of the school.", "سجل المدرسة في الـ CRM.")],
    rules: [
      T("While a person has the chat, the agent writes nothing in it.", "ما دام شخص يمسك المحادثة فالوكيل لا يكتب فيها."),
      T("A chat goes back to the agent only after a person answered the last message.", "لا تعود المحادثة إلى الوكيل إلا بعد أن يجيب شخص آخر رسالة."),
      T("A school that opted out stays out.", "المدرسة التي اختارت عدم التواصل تبقى كذلك."),
    ],
  }),
]
