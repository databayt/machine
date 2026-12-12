// docs/stations/department/sales: the Sales folder: its six parts and their ready requests.
// Written from kun/departments/sales/pack.json (its card, subs and constraints), settings.json and its formulas.
import type { Page } from "../../config.ts"
import { C, ready, S, T } from "../helpers.ts"
import { ID } from "./sales-id.ts"
import { SALES_DEALS } from "./sales-deals.ts"
import { SALES_CHAT } from "./sales-chat.ts"
import { SALES_JOBS } from "./sales-jobs.ts"
import { SALES_LEADS } from "./sales-leads.ts"
import { SALES_OUTREACH } from "./sales-outreach.ts"
import { SALES_PAYMENTS } from "./sales-payments.ts"

export const SALES: Page[] = [
  {
    id: ID,
    parent: "order-department",
    title: T("Sales", "المبيعات"),
    lead: T(
      "Schools that fit become schools that pay. Sales finds them, reaches them through the outreach loop, turns each reply into a qualified conversation, quotes and closes at the approved price, and collects every instalment. The loop sends on its own, inside its cap and quiet hours.",
      "المدارس المناسبة تصبح مدارس تدفع. المبيعات تجدها، وتصلها عبر حلقة التواصل، وتحوّل كل رد إلى محادثة مؤهَّلة، وتسعّر وتغلق بالسعر المعتمد، وتحصّل كل قسط. والحلقة ترسل وحدها ضمن سقفها وساعات هدوئها.",
    ),
    blocks: [
      {
        head: T("Inside Sales", "داخل المبيعات"),
        cards: [
          C(`${ID}-leads`, "UserSearch", "Measure the contact gap, score schools, draw the shortlist.", "قِس فجوة التواصل، وقيّم المدارس، واسحب القائمة المختصرة."),
          C(`${ID}-outreach`, "Send", "Reach the shortlist through the loop: the queue, follow-ups and the line.", "صِل إلى القائمة عبر الحلقة: الطابور والمتابعات والخط."),
          C(`${ID}-chat`, "MessagesSquare", "Turn a reply into a qualified conversation, or take it over.", "حوّل الرد إلى محادثة مؤهَّلة، أو استلمها."),
          C(`${ID}-deals`, "Handshake", "Quote, propose, pitch and close at the approved price.", "سعّر واعرض وقدّم وأغلق بالسعر المعتمد."),
          C(`${ID}-payments`, "Banknote", "What is due, the reminder, and the money that arrived.", "المستحق، والتذكير، والمال الذي وصل."),
          C(`${ID}-jobs`, "Briefcase", "Posted jobs, gigs, tenders and grants that pay us.", "وظائف ومهام ومناقصات ومنح منشورة تدفع لنا."),
          C(`${ID}-pickup`, "Inbox", "Do a work order given to you.", "نفّذ أمر عمل أُسند إليك."),
        ],
      },
      {
        head: T("The road of a school", "طريق المدرسة"),
        items: [
          T("Eight gates, in order: reached, delivered, replied, qualified, tenant, trial, quoted, paid.", "ثماني بوابات بالترتيب: وصلنا، سُلّمت، ردّ، مؤهَّل، مستأجر، تجربة، عرض سعر، دفع."),
          T("Leads fills the shortlist, Outreach reaches it, Chat takes it to qualified, Deals to quoted, Payments to paid.", "العملاء المحتملون تملأ القائمة، والتواصل يصلها، والمحادثات تبلغ بها التأهيل، والصفقات عرض السعر، والتحصيل الدفع."),
          T("A signed school goes to Success to go live. A paying school with a problem goes to the Desk. Company cash goes to Business.", "المدرسة الموقِّعة تذهب إلى النجاح لتبدأ. والمدرسة الدافعة صاحبة المشكلة تذهب إلى المكتب. ونقد الشركة يذهب إلى الأعمال."),
        ],
      },
      {
        head: T("Its two numbers", "رقماه"),
        items: [
          T("The result: SAR collected this month.", "النتيجة: الريالات المحصَّلة هذا الشهر."),
          T("The lead: qualified conversations this week.", "المؤشر السابق: المحادثات المؤهَّلة هذا الأسبوع."),
          T("Both come from the CRM's sales metrics, never from memory.", "كلاهما من مقاييس المبيعات في الـ CRM، لا من الذاكرة."),
        ],
      },
      {
        head: T("When it runs", "متى يعمل"),
        items: [
          T("Sunday: the sales review. Each part's two numbers and the biggest stall in the funnel.", "الأحد: مراجعة المبيعات. رقما كل جزء وأكبر تعطّل في القمع."),
          T("On its own: the loop's tick and its follow-ups, at most twice a day, under the owner's standing yes.", "وحدها: نبضة الحلقة ومتابعاتها، مرتين في اليوم على الأكثر، بموافقة المالك القائمة."),
          T("The owner gives one yes per wave, before anything new goes out.", "يعطي المالك موافقة واحدة لكل موجة، قبل أن يخرج أي جديد."),
        ],
      },
      {
        head: T("Always true here", "ما يسري هنا دائماً"),
        items: [
          T("A price comes only from the approved pricing. Nobody invents a price, a discount or a clause.", "السعر يأتي من التسعير المعتمد فقط. ولا أحد يخترع سعراً أو خصماً أو بنداً."),
          T(
            "Nothing reaches a school outside the outreach loop: its funnel version, daily cap, quiet hours (09–20 Khartoum) and stop list. Discounts, contracts and anger go to a person.",
            "لا يصل شيء إلى مدرسة خارج حلقة التواصل: نسخة القمع والسقف اليومي وساعات الهدوء (09–20 بتوقيت الخرطوم) وقائمة التوقف. أما الخصومات والعقود والغضب فتذهب إلى شخص.",
          ),
          T("Every contact is logged in the CRM. Nothing lives only in the chat.", "كل تواصل يُسجَّل في الـ CRM. ولا يبقى شيء في المحادثة وحدها."),
          T("No contact details or personal data outside the CRM. A note or an issue carries the record number only.", "لا بيانات اتصال ولا بيانات شخصية خارج الـ CRM. والملاحظة أو القضية تحمل رقم السجل فقط."),
        ],
      },
      {
        head: T("Where it works", "أين يعمل"),
        items: [
          T("Repos: kun, hogwarts and mkan. The menu shows the tabs that fit the part and the repo you pick.", "المستودعات: kun وhogwarts وmkan. وتُظهر القائمة الألسنة التي تناسب الجزء والمستودع الذي تختاره."),
          T("Its data is private: only Claude, with your own sign-in.", "بياناته خاصة: Claude وحده، وبتسجيل دخولك أنت."),
        ],
      },
    ],
  },

  ...SALES_LEADS,
  ...SALES_OUTREACH,
  ...SALES_CHAT,
  ...SALES_DEALS,
  ...SALES_PAYMENTS,
  ...SALES_JOBS,

  // A loose request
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
