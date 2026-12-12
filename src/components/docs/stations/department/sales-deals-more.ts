// docs/stations/department/sales-deals-more: the Deals part's pitch, trial check and weekly review.
import type { Page } from "../../config.ts"
import { B, ready, S, T } from "../helpers.ts"
import { ID } from "./sales-id.ts"

export const DEALS_MORE: Page[] = [
  ready(ID + "-deals", "pitch", T("Pitch a block", "اعرض بلوكاً"), T("For showing one product block to a lead. It drafts the pitch and sends nothing.", "لعرض بلوك من المنتج على عميل محتمل. يصيغ العرض ولا يرسل شيئاً."), {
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
  ready(ID + "-deals", "trial", T("Check a trial", "افحص التجربة"), T("For a school in its free month, so the trial ends in a decision and not in silence.", "لمدرسة في شهرها المجاني، كي تنتهي التجربة بقرار لا بصمت."), {
    flow: [
      S("start", "You give the CRM record of the school in trial", "تعطي سجل المدرسة التي في التجربة"),
      S("step", "It reads the stage, the trial start and the last touch", "يقرأ المرحلة وبداية التجربة وآخر تواصل"),
      S("ask", "May it read the school's usage? It reads production.", "هل يقرأ استخدام المدرسة؟ إنه يقرأ الإنتاج.", undefined, undefined, [
        B("no", "لا", [S("step", "Usage is marked unmeasured, never guessed", "يُعلَّم الاستخدام بأنه غير مقيس، ولا يُخمَّن")]),
        B("yes", "نعم", [S("step", "It reads attendance, exams and active users for the month", "يقرأ الحضور والاختبارات والمستخدمين النشطين للشهر")]),
      ]),
      S("step", "It sets the next step with a date, and whether a quote is due now", "يحدد الخطوة التالية بتاريخها، وهل حان عرض السعر"),
      S("end", "You get days left, usage and a touch to the school, marked not sent", "تصلك الأيام الباقية والاستخدام ورسالة للمدرسة، معلَّمة بأنها لم تُرسل"),
    ],
    say: [T("“Check the trial”", "«افحص التجربة»"), T("“How is the trial going?”", "«كيف التجربة؟»")],
    needs: [T("The CRM record of the school.", "سجل المدرسة في الـ CRM.")],
    rules: [
      T("The trial is one free month. An extension, a price or a discount is a question for you.", "التجربة شهر مجاني واحد. والتمديد أو السعر أو الخصم سؤال لك."),
      T("Nothing is sent and no note is written until you say yes.", "لا يُرسل شيء ولا تُكتب ملاحظة حتى تقول نعم."),
    ],
  }),
  ready(ID + "-deals", "review", T("Deals to close", "صفقات للإغلاق"), T("For the Tuesday pipeline line: every open deal and what it needs. It only reads.", "لسطر خط الصفقات يوم الثلاثاء: كل صفقة مفتوحة وما تحتاجه. يقرأ فقط."), {
    flow: [
      S("start", "You ask for the open deals", "تطلب الصفقات المفتوحة"),
      S("step", "It takes every school at demo, trial, pilot or quoted", "يأخذ كل مدرسة في العرض الحي أو التجربة أو التجريب أو عرض السعر"),
      S("step", "It ranks them nearest to payment first, with days in stage", "يرتّبها الأقرب إلى الدفع أولاً، مع أيام بقائها في المرحلة"),
      S("step", "It adds quoted SAR and pipeline SAR", "يضيف الريالات المعروضة وريالات الخط"),
      S("end", "You get the table and the three deals to close this week, each with its next request", "يصلك الجدول والصفقات الثلاث التي تُغلق هذا الأسبوع، لكلٍّ طلبها التالي"),
    ],
    say: [T("“Deals to close”", "«صفقات للإغلاق»"), T("“Open deals review”", "«مراجعة الصفقات المفتوحة»")],
    needs: [T("Nothing. It reads the CRM and the sales numbers.", "لا شيء. يقرأ الـ CRM وأرقام المبيعات.")],
    rules: [
      T("Amounts come only from the quote or the contract. Without one, the amount is unknown.", "المبالغ من العرض أو العقد فقط. وبدونهما يكون المبلغ غير معروف."),
      T("Schools show as record numbers only.", "تظهر المدارس بأرقام السجلات فقط."),
      T("It changes nothing in the CRM and sends nothing.", "لا يغيّر شيئاً في الـ CRM ولا يرسل شيئاً."),
    ],
  }),
]
