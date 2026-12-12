// docs/stations/department/sales-payments: the Sales folder's Payments part with its ready requests.
import type { Page } from "../../config.ts"
import { B, C, part, ready, S, T } from "../helpers.ts"
import { ID } from "./sales-id.ts"

export const SALES_PAYMENTS: Page[] = [
  {
    id: `${ID}-payments`,
    parent: ID,
    title: T("Payments", "التحصيل"),
    lead: T("Payments collects what is owed, instalment by instalment: four payments of 25% on consecutive month-ends. It lists what is due, drafts the reminders and records the money once you confirm it arrived.", "التحصيل يجمع المستحق قسطاً قسطاً: أربع دفعات من 25% في نهايات أشهر متتالية. يسرد المستحق، ويصيغ التذكيرات، ويسجّل المال حين تؤكد وصوله."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-payments-due`, "CalendarDays", "What is due this month and what is late.", "المستحق هذا الشهر والمتأخر."),
          C(`${ID}-payments-collect`, "Banknote", "Draft the reminder for each late or due instalment.", "صُغ التذكير لكل قسط متأخر أو مستحق."),
          C(`${ID}-payments-record`, "Receipt", "Record a payment once the money arrived.", "سجّل دفعة حين يصل المال."),
        ],
      },
      ...part({
        owns: [
          T("The instalment schedule of every signed school.", "جدول أقساط كل مدرسة موقِّعة."),
          T("The due list and the reminders.", "قائمة المستحق والتذكيرات."),
          T("The record of each payment received.", "سجل كل دفعة مستلمة."),
        ],
        not: [
          T("Quoting and signing the deal: Deals.", "التسعير وتوقيع الصفقة: الصفقات."),
          T("Company cash, costs and the runway: Business.", "نقد الشركة وتكاليفها ومدة بقائها: الأعمال."),
          T("A paying school's problem with the product: the Desk, in Support.", "مشكلة مدرسة دافعة مع المنتج: المكتب، في الدعم."),
        ],
        numbers: [
          T("The result: collected ÷ due.", "النتيجة: المحصَّل ÷ المستحق."),
          T("The lead: days overdue.", "المؤشر السابق: أيام التأخير."),
        ],
        runs: [T("Five days before each month-end: the due list.", "قبل نهاية كل شهر بخمسة أيام: قائمة المستحق.")],
        menu: [T("Hogwarts: Due. Mkan and Kun: the Board.", "هوغورتس: المستحق. مكان وكن: اللوحة.")],
      }),
      { head: T("Where it works", "أين يعمل"), items: [T("Repos: hogwarts and mkan.", "المستودعان: hogwarts وmkan.")] },
    ],
  },
  ready(ID + "-payments", "due", T("Who owes us", "من عليه دفعة"), T("For the instalments due this month and those already late. It only reads.", "للأقساط المستحقة هذا الشهر والمتأخرة. يقرأ فقط."), {
    flow: [
      S("start", "You ask what is due this month", "تسأل ما المستحق هذا الشهر"),
      S("step", "It reads the instalment schedule and the daily list", "يقرأ جدول الأقساط والقائمة اليومية"),
      S("ask", "Is there a schedule?", "هل يوجد جدول؟", undefined, undefined, [
        B("no", "لا", [S("end", "It says so and lists nothing from memory.", "يقول ذلك ولا يسرد شيئاً من الذاكرة.")]),
        B("yes", "نعم", [S("step", "Each instalment: its number of four, amount, due date and status", "كل قسط: رقمه من أربعة، ومبلغه، وموعده، وحالته")]),
      ]),
      S("end", "You get the table, the totals per currency, and the rows that need a reminder", "يصلك الجدول، والمجاميع لكل عملة، والصفوف التي تحتاج تذكيراً"),
    ],
    say: [T("“Who owes us?”", "«من عليه دفعة؟»"), T("“Due this month”", "«المستحق هذا الشهر»")],
    needs: [T("Nothing. It reads the schedule.", "لا شيء. يقرأ الجدول.")],
    rules: [
      T("Amounts and dates come only from the schedule. Without one, the amount is unknown.", "المبالغ والمواعيد من الجدول فقط. وبدونه يكون المبلغ غير معروف."),
      T("An instalment is paid only when the schedule says so. A promise stays a promise.", "لا يُعدّ القسط مدفوعاً إلا إذا قال الجدول ذلك. والوعد يبقى وعداً."),
      T("Schools show as record numbers only.", "تظهر المدارس بأرقام السجلات فقط."),
    ],
  }),
  ready(ID + "-payments", "collect", T("Collect a payment", "تحصيل دفعة"), T("For seeing which instalments are late or due soon. It only reads and drafts.", "لمعرفة أي دفعات متأخرة أو قريبة الاستحقاق. يقرأ ويصيغ فقط."), {
    flow: [
      S("start", "You ask who owes us", "تسأل من عليه دفعة"),
      S("step", "It reads each deal's contract and the payments logged", "يقرأ عقد كل صفقة والدفعات المسجّلة"),
      S("step", "It lists every instalment that is late or due soon", "يسرد كل دفعة متأخرة أو قريبة الاستحقاق"),
      S("step", "It drafts one short reminder for each, Arabic first", "يصيغ تذكيراً قصيراً لكل واحدة، بالعربية أولاً"),
      S("end", "You get the table, and two questions: what was paid, shall I send", "يصلك الجدول وسؤالان: ما الذي دُفع، وهل أرسل"),
    ],
    say: [T("“Collect a payment”", "«تحصيل دفعة»"), T("“Who owes us?”", "«من عليه دفعة؟»")],
    needs: [T("Nothing. It reads the CRM.", "لا شيء. يقرأ الـ CRM."), T("How far ahead to look, if you want a window.", "إلى أي مدى يتطلع، إن أردت نافذة زمنية.")],
    rules: [
      T("Amounts come only from the contract on the deal. If there is none, it says unknown and asks you.", "المبالغ من عقد الصفقة فقط. وإن لم يوجد قال غير معروف وسألك."),
      T("A payment counts as collected only when you confirm the money arrived. A promise or a screenshot is logged as a promise.", "لا تُحسب الدفعة محصّلة إلا حين تؤكد وصول المال. والوعد أو لقطة الشاشة يُسجَّل وعداً."),
      T("Reminders are polite and short, on the school's own channel. None before the due date unless the school asked.", "التذكيرات مهذبة وقصيرة، على قناة المدرسة نفسها. ولا شيء قبل الاستحقاق إلا إذا طلبت المدرسة."),
      T("It changes nothing in the CRM and sends nothing.", "لا يغيّر شيئاً في الـ CRM ولا يرسل شيئاً."),
    ],
  }),
  ready(ID + "-payments", "record", T("Record a payment", "سجّل دفعة"), T("For money that arrived from a school. It writes only after you confirm it.", "لمال وصل من مدرسة. يكتب فقط بعد أن تؤكده."), {
    flow: [
      S("start", "You give the school's record and the amount in SAR", "تعطي سجل المدرسة والمبلغ بالريال"),
      S("ask", "Did the money arrive? You say so here.", "هل وصل المال؟ تقول ذلك هنا.", undefined, undefined, [
        B("no", "لا", [S("end", "Nothing is recorded. A promise or a screenshot is not cash.", "لا يُسجَّل شيء. الوعد أو لقطة الشاشة ليسا نقداً.")]),
        B("yes", "نعم", [S("step", "It shows a dry run of the line it will write", "يعرض تجربة للسطر الذي سيكتبه")]),
      ]),
      S("step", "On your yes it writes the payment, marks the instalment paid and moves the stage to paid", "بموافقتك يكتب الدفعة، ويعلّم القسط مدفوعاً، وينقل المرحلة إلى دفع"),
      S("end", "You get the instalment paid, the stage now, and the next instalment with its date", "يصلك القسط المدفوع، والمرحلة الآن، والقسط التالي بموعده"),
    ],
    say: [T("“Record a payment”", "«سجّل دفعة»"), T("“The money arrived”", "«وصل المال»")],
    needs: [T("The CRM record of the school.", "سجل المدرسة في الـ CRM."), T("The amount in SAR.", "المبلغ بالريال.")],
    rules: [
      T("Collected SAR is the company's north star, so only money that arrived counts.", "الريالات المحصَّلة نجم الشركة الهادي، لذا لا يُحسب إلا المال الذي وصل."),
      T("If the amount matches no instalment, it asks. It never edits the schedule.", "إن لم يطابق المبلغ أي قسط سأل. ولا يعدّل الجدول أبداً."),
      T("One payment is never counted twice.", "لا تُحسب الدفعة الواحدة مرتين."),
    ],
  }),
]
