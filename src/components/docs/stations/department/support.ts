// docs/stations/department/support: the Support folder: its four parts, their ready requests, and the page of the Support line that tells each in full.
// Written from kun/departments/support/pack.json and its formulas.
import type { Page } from "../../config.ts"
import { B, C, ready, S, T } from "../helpers.ts"
import { SUPPORT_DESK } from "./support-desk.ts"
import { SUPPORT_KNOWLEDGE } from "./support-knowledge.ts"
import { SUPPORT_INCIDENTS } from "./support-incidents.ts"

const ID = "order-department-support"

export const SUPPORT: Page[] = [
  {
    id: ID,
    parent: "order-department",
    title: T("Support", "الدعم"),
    lead: T(
      "Support answers schools, finds why things break and keeps the products and domains healthy. It has four parts. Nothing reaches a person without the owner's explicit yes.",
      "الدعم يجيب المدارس، ويعرف لماذا يتعطل الشيء، ويحافظ على سلامة المنتجات والنطاقات. ولا يصل شيء إلى أي شخص دون موافقة المالك الصريحة.",
    ),
    blocks: [
      {
        head: T("Inside Support", "داخل الدعم"),
        cards: [
          C(`${ID}-desk`, "Headset", "School cases, the doors and user reports.", "حالات المدارس والأبواب وبلاغات المستخدمين."),
          C(`${ID}-knowledge`, "BookOpen", "Answers, guides, videos and gaps.", "الإجابات والأدلة والفيديو والفجوات."),
          C(`${ID}-incidents`, "Siren", "Outages, deploys and domains.", "الانقطاعات والنشر والنطاقات."),
          C(`${ID}-success`, "HeartPulse", "Take a school from yes to live.", "خذ مدرسة من الموافقة إلى التشغيل."),
          C(`${ID}-classify`, "Split", "Sort an incoming case: guide or change.", "افرز حالة واردة: دليل أو تعديل."),
          C(`${ID}-pickup`, "Inbox", "Do a work order given to you.", "نفّذ أمر عمل أُسند إليك."),
        ],
      },
      { head: T("How the line works", "كيف يعمل الخط"), cards: [C("support-line", "LifeBuoy", "The eight stations from a door to the ledger, each card with its reason.", "المحطات الثماني من الباب إلى السجل، وكل بطاقة مع سببها.")] },
      {
        head: T("Always true here", "ما يسري هنا دائماً"),
        items: [
          T("The paying customer comes first. A school that is down is P0.", "العميل الذي يدفع أولاً. والمدرسة المتوقفة هي P0."),
          T("A report is never worked until a decision-maker has accepted it.", "لا يُعمل على بلاغ ما لم يقبله صاحب قرار."),
          T(
            "Answers go in the customer's language, calm, with no promise we cannot keep. Nothing reaches a person without the owner's explicit yes.",
            "الأجوبة بلغة العميل، هادئة، دون وعد لا نستطيع الوفاء به. ولا يصل شيء إلى أي شخص دون موافقة المالك الصريحة.",
          ),
          T("No student or parent data outside the ticket. A note or an issue carries the case number only.", "لا بيانات طلاب ولا أولياء أمور خارج التذكرة. والملاحظة أو القضية تحمل رقم الحالة فقط."),
        ],
      },
      {
        head: T("Where it works", "أين يعمل"),
        items: [
          T("Repos: hogwarts, kun and mkan.", "المستودعات: hogwarts وkun وmkan."),
          T("Its data is private: only Claude, with your own sign-in.", "بياناته خاصة: Claude وحده، وبتسجيل دخولك أنت."),
        ],
      },
    ],
  },

  ...SUPPORT_DESK,
  ...SUPPORT_KNOWLEDGE,
  ...SUPPORT_INCIDENTS,

  // Loose requests
  ready(ID, "classify", T("Classify a case", "صنّف حالة واردة"), T("For deciding whether an incoming case needs a guide, a change, or both. It only reads.", "لتقرير هل تحتاج حالة واردة دليلاً أو تعديلاً أو كليهما. يقرأ فقط."), {
    flow: [
      S("start", "A case arrives through one of the doors", "تصل حالة من أحد الأبواب"),
      S("step", "It reads the case, with its voice notes, videos and screenshots", "يقرأ الحالة، مع ملاحظاتها الصوتية ومقاطعها ولقطاتها"),
      S("step", "It checks the help guides and the knowledge base", "يراجع أدلة المساعدة وقاعدة المعرفة"),
      S("ask", "What does the case need?", "ماذا تحتاج الحالة؟", undefined, undefined, [
        B("a guide", "دليل", [S("step", "A guide or entry already answers it, so it points there", "دليل أو مدخل يجيب عنها، فيشير إليه")]),
        B("a change", "تعديل", [S("step", "The product is wrong or missing something, so it finds where", "المنتج خاطئ أو ناقص، فيحدد أين")]),
        B("both", "كلاهما", [S("step", "It answers now, and marks the product fix too", "يجيب الآن، ويعلّم إصلاح المنتج أيضاً")]),
      ]),
      S("step", "It writes the work order for the next agent", "يكتب أمر العمل للوكيل التالي"),
      S("end", "You get the verdict, how sure it is, and the order", "يصلك الحكم ودرجة تأكده والأمر"),
    ],
    say: [T("“Classify the case”", "«صنّف الحالة»"), T("“Guide or change?”", "«دليل أو تعديل؟»")],
    needs: [T("The case number.", "رقم الحالة.")],
    rules: [
      T("It only reads. It edits no file, posts nothing and touches no production.", "يقرأ فقط. لا يعدّل ملفاً ولا ينشر شيئاً ولا يمس الإنتاج."),
      T("It never invents a feature. If neither the guides nor the code show it exists, it chooses change.", "لا يخترع ميزة. وإن لم تُظهر الأدلة ولا الشيفرة أنها موجودة اختار تعديلاً."),
      T("No names, numbers, emails or PINs. A person is described by role only.", "لا أسماء ولا أرقام ولا بريد ولا PIN. يوصف الشخص بدوره فقط."),
    ],
  }),
  ready(ID, "pickup", T("My work order", "أمر عملي"), T("For a support work order on GitHub that is assigned to you.", "لأمر عمل في الدعم على GitHub أُسند إليك."), {
    flow: [
      S("start", "You give the link of the order", "تعطي رابط الأمر"),
      S("step", "It reads the order and claims it", "يقرأ الأمر ويستلمه"),
      S("step", "It does what the order asks", "ينفّذ ما يطلبه الأمر"),
      S("step", "It logs the result where the order says", "يسجّل النتيجة حيث يقول الأمر"),
      S("end", "It replies on the issue: what is done, where it stands, what is left", "يرد على القضية: ما تم وأين وصل وما بقي"),
    ],
    say: [T("“My work order”", "«طلب العمل»"), T("“My task”", "«مهمتي»")],
    needs: [T("The link of the issue.", "رابط القضية.")],
    rules: [
      T("It does only what the order says. If it is blocked, it says so on the issue.", "ينفّذ ما يقوله الأمر فقط. وإن تعذّر العمل قال ذلك على القضية."),
      T("No names, numbers or personal data on the issue.", "لا أسماء ولا أرقام ولا بيانات شخصية على القضية."),
      T("Anything addressed to a person is a draft that waits for the owner's explicit yes.", "كل ما يوجَّه إلى شخص مسودة تنتظر موافقة المالك الصريحة."),
    ],
  }),
]
