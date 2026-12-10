// docs/stations/department/sales-chat: the Sales folder's Chat part with its ready requests.
import type { Page } from "../../config.ts"
import { B, C, ready, S, T } from "../helpers.ts"
import { ID } from "./sales-id.ts"

export const SALES_CHAT: Page[] = [
  {
    id: `${ID}-chat`,
    parent: ID,
    title: T("Chat", "المحادثات"),
    lead: T("Chat holds the live conversations with schools: who is answering, the stage, and taking a chat over from the agent.", "هذا الجزء يحمل المحادثات الحية مع المدارس: من يجيب، والمرحلة، واستلام المحادثة من الوكيل."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-chat-reply`, "MessageSquareReply", "Record a reply in the CRM.", "سجّل رداً في الـ CRM."),
          C(`${ID}-chat-takeover`, "Users", "Take a chat over, or give it back.", "استلم محادثة أو أعدها."),
        ],
      },
      { head: T("Where it works", "أين يعمل"), items: [T("Repo: hogwarts.", "المستودع: hogwarts.")] },
    ],
  },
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
