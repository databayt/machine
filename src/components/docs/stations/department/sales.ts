// docs/stations/department/sales: the Sales folder: its six parts and their ready requests.
// Written from kun/departments/sales/pack.json and its formulas.
import type { Page } from "../../config.ts"
import { B, C, ready, S, T } from "../helpers.ts"
import { ID } from "./sales-id.ts"
import { SALES_DEALS } from "./sales-deals.ts"
import { SALES_CHAT } from "./sales-chat.ts"
import { SALES_JOBS } from "./sales-jobs.ts"
import { SALES_LEADS } from "./sales-leads.ts"
import { SALES_OUTREACH } from "./sales-outreach.ts"

export const SALES: Page[] = [
  {
    id: ID,
    parent: "order-department",
    title: T("Sales", "المبيعات"),
    lead: T(
      "Sales finds schools, sends the waves, answers their chats, writes proposals and collects what is owed. Nothing is ever sent without your yes.",
      "المبيعات تجد المدارس، وترسل الموجات، وتجيب محادثاتها، وتكتب العروض، وتحصّل المستحق. ولا يُرسل شيء قبل موافقتك.",
    ),
    blocks: [
      {
        head: T("Inside Sales", "داخل المبيعات"),
        cards: [
          C(`${ID}-leads`, "UserSearch", "Find schools, score them, shortlist the next wave.", "ابحث عن مدارس وقيّمها واختر قائمة الموجة القادمة."),
          C(`${ID}-outreach`, "Send", "The queue, follow-ups and the controls of the line.", "الطابور والمتابعات وأزرار الخط."),
          C(`${ID}-chat`, "MessagesSquare", "Live chats with schools, and taking one over.", "المحادثات الحية مع المدارس، واستلام إحداها."),
          C(`${ID}-deals`, "Handshake", "Quotes, proposals and closing a deal.", "عروض الأسعار والعروض وإغلاق الصفقة."),
          C(`${ID}-payments`, "Banknote", "Who owes us, and the reminder to send.", "من عليه دفعة، وتذكير يُرسل له."),
          C(`${ID}-jobs`, "Briefcase", "Jobs, gigs, tenders and grants to apply to.", "وظائف ومهام ومناقصات ومنح للتقديم عليها."),
          C(`${ID}-pitch`, "Presentation", "Pitch one product block to a lead.", "اعرض بلوكاً من المنتج على عميل محتمل."),
          C(`${ID}-pickup`, "Inbox", "Do a work order given to you.", "نفّذ أمر عمل أُسند إليك."),
        ],
      },
      {
        head: T("Always true here", "ما يسري هنا دائماً"),
        items: [
          T("A price comes only from the approved pricing. Nobody invents a price, a discount or a clause.", "السعر يأتي من التسعير المعتمد فقط. ولا أحد يخترع سعراً أو خصماً أو بنداً."),
          T(
            "Nothing reaches a school outside an approved wave. One yes covers a wave's schools and its exact messages. Replies, later touches and anything off the template wait for a person.",
            "لا يصل شيء إلى مدرسة خارج موجة معتمدة. موافقة واحدة تشمل مدارس الموجة ونصوص رسائلها كما هي. أما الردود والمحاولات اللاحقة وكل ما يخرج عن القالب فينتظر شخصاً.",
          ),
          T("Every contact is logged in the CRM. Nothing lives only in the chat.", "كل تواصل يُسجَّل في الـ CRM. ولا يبقى شيء في المحادثة وحدها."),
          T("No contact details or personal data outside the CRM. A note or an issue carries the record number only.", "لا بيانات اتصال ولا بيانات شخصية خارج الـ CRM. والملاحظة أو القضية تحمل رقم السجل فقط."),
        ],
      },
      {
        head: T("Where it works", "أين يعمل"),
        items: [
          T("Repos: kun, hogwarts and mkan.", "المستودعات: kun وhogwarts وmkan."),
          T("Its data is private: only Claude, with your own sign-in.", "بياناته خاصة: Claude وحده، وبتسجيل دخولك أنت."),
        ],
      },
    ],
  },

  ...SALES_LEADS,
  ...SALES_OUTREACH,
  ...SALES_CHAT,
  ...SALES_DEALS,
  ...SALES_JOBS,

  // Loose requests
  ready(ID, "pitch", T("Pitch a block", "اعرض بلوكاً"), T("For showing one product block to a lead. It drafts the pitch and sends nothing.", "لعرض بلوك من المنتج على عميل محتمل. يصيغ العرض ولا يرسل شيئاً."), {
    flow: [
      S("start", "You name the block, and the lead's record if you have one", "تسمّي البلوك، وسجل العميل إن وُجد"),
      S("step", "It reads the block's own code and docs first", "يقرأ شيفرة البلوك ووثائقه أولاً"),
      S("ask", "Could it read them?", "هل استطاع قراءتها؟", undefined, undefined, [
        B("no", "لا", [S("fail", "It says so and stops. No pitch from memory.", "يقول ذلك ويتوقف. لا عرض من الذاكرة.")]),
        B("yes", "نعم", [S("step", "It picks one small real result the lead can picture", "يختار نتيجة صغيرة حقيقية يتخيلها العميل")]),
      ]),
      S("step", "It writes a short message, or the points for a live demo", "يكتب رسالة قصيرة، أو نقاط لعرض حي"),
      S("end", "You get the draft and the list of what it read", "يصلك المسودة وقائمة ما قرأه"),
    ],
    say: [T("“Pitch this block”", "«قدّم البلوك»"), T("“Block pitch”", "«عرض البلوك»")],
    needs: [T("The block.", "البلوك."), T("The CRM record of the lead, if the pitch is for one lead.", "سجل العميل، إن كان العرض لعميل بعينه.")],
    rules: [
      T("It names only what it saw the block do. No invented feature.", "يذكر ما رآه البلوك يفعله فقط. لا ميزة مخترعة."),
      T("No price, discount or term. A price is the approved price, not this pitch.", "لا سعر ولا خصم ولا شرط. السعر هو السعر المعتمد، لا هذا العرض."),
      T("Nothing is sent or logged until you say yes.", "لا يُرسل شيء ولا يُسجَّل حتى تقول نعم."),
    ],
  }),
  ready(ID, "pickup", T("My work order", "أمر عملي"), T("For a sales work order on GitHub that is assigned to you.", "لأمر عمل في المبيعات على GitHub أُسند إليك."), {
    flow: [
      S("start", "You give the link of the order", "تعطي رابط الأمر"),
      S("step", "It reads the order and claims it", "يقرأ الأمر ويستلمه"),
      S("step", "The call or visit is made", "يتم الاتصال أو الزيارة"),
      S("step", "The result is logged on the CRM record the order names", "تُسجَّل النتيجة في سجل الـ CRM الذي يذكره الأمر"),
      S("end", "It replies on the issue: what is done, the stage, what is left", "يرد على القضية: ما تم والمرحلة وما بقي"),
    ],
    say: [T("“My sales order”", "«طلب المبيعات»"), T("“My task”", "«مهمتي»")],
    needs: [T("The link of the issue.", "رابط القضية.")],
    rules: [
      T("It does only what the order says. If it is blocked, it says so on the issue.", "ينفّذ ما يقوله الأمر فقط. وإن تعذّر العمل قال ذلك على القضية."),
      T("No contact details or agreed figures on the issue. They live in the CRM record.", "لا بيانات اتصال ولا أرقام متفق عليها على القضية. تبقى في سجل الـ CRM."),
    ],
  }),
]
