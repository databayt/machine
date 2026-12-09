// docs/gate-score — the score child of the gate station.
import type { Page } from "../config.ts"
import { B, S, T } from "./helpers.ts"

export const GATE_SCORE: Page[] = [
  {
    id: "order-gate-score",
    parent: "order-gate",
    title: T("Department score", "نقاط القسم"),
    lead: T(
      "The gate corrects your words and scores every department. It picks the top one only when its lead is clear.",
      "تصحّح البوابة كلماتك وتحسب نقاط كل قسم. ولا تختار الأعلى إلا حين يكون تقدمه واضحاً.",
    ),
    blocks: [
      {
        head: T("From points to a department", "من النقاط إلى القسم"),
        flow: [
          S("start", "Your words are corrected from the learned dictionary", "تُصحَّح كلماتك من القاموس المتعلَّم"),
          S("step", "Every allowed department gets its points", "يحصل كل قسم مسموح به على نقاطه", "intent/scoring.rs score_depts"),
          S("ask", "Is the top score at least 2, with a lead of at least 1 over the second?", "هل أعلى نقاط 2 على الأقل مع تقدم نقطة على الأقل على الثاني؟", "intent/scoring.rs score_depts", undefined, [
            B("yes", "نعم", [S("step", "The top department is used", "يُستخدم القسم الأعلى")]),
            B("no", "لا", [S("step", "The department you selected stands", "يبقى القسم الذي حددته")]),
          ]),
          S("step", "The formula and the sub-department of that department are read", "تُقرأ صيغة ذلك القسم وقسمه الفرعي", "intent/gating.rs run_gate"),
          S("ask", "Fewer than 3 words, or no department was picked?", "أقل من 3 كلمات، أو لم يُختر قسم؟", "intent/gating.rs run_gate", undefined, [
            B("yes", "نعم", [S("end", "The text is loose. See Route and refine", "النص فضفاض. انظر المسار والتنقيح")]),
            B("no", "لا", [S("end", "The text is clear enough to route as it is", "النص واضح بما يكفي ليُوجَّه كما هو")]),
          ]),
        ],
      },
      {
        head: T("Correct the words", "تصحيح الكلمات"),
        items: [
          T("Whole words only, from a dictionary the gate learns. It never guesses.", "كلمات كاملة فقط، من قاموس تتعلمه البوابة. ولا تخمّن أبداً."),
          T("A fix you undid in this session is not applied again.", "الإصلاح الذي تراجعت عنه في هذه الجلسة لا يُطبَّق ثانية."),
          T("If the dictionary is missing or damaged, the gate carries on without it.", "إن غاب القاموس أو تلف مضت البوابة بدونه."),
        ],
      },
      {
        head: T("Points", "النقاط"),
        items: [
          T("A keyword of the department: +3. A skill or agent: +2. A repo: +1.", "كلمة مفتاحية من القسم: +3. ومهارة أو وكيل: +2. ومستودع: +1."),
          T("A trigger phrase of a formula: +3, once per formula.", "عبارة إطلاق صيغة: +3، مرة لكل صيغة."),
          T("Words the gate learned from past runs add their weight, at most 3 for one word.", "الكلمات التي تعلمتها البوابة من التشغيلات السابقة تضيف وزنها، بحد أقصى 3 للكلمة."),
          T("A known wrong route takes 3 points off the department it wrongly went to.", "التوجيه الخاطئ المعروف يخصم 3 نقاط من القسم الذي ذهب إليه خطأً."),
          T("The top department wins with at least 2 points and a lead of 1. Otherwise yours stands.", "يفوز القسم الأعلى بنقطتين على الأقل وتقدم نقطة. وإلا يبقى قسمك."),
        ],
      },
      {
        head: T("Formula and part", "الصيغة والجزء"),
        items: [
          T("The formula whose trigger phrase fits your words best is used. The same text always gives the same one.", "تُستخدم الصيغة التي تلائم عبارة إطلاقها كلماتك أكثر. والنص نفسه يعطي الصيغة نفسها دائماً."),
          T("A sub-department is used when its keywords clearly beat the others. A tie means none.", "يُستخدم القسم الفرعي حين تتفوق كلماته بوضوح. والتعادل يعني بلا قسم فرعي."),
          T("The gate keeps every department's score and its reasons for the ledger.", "تحتفظ البوابة بنقاط كل قسم وأسبابها للسجل."),
        ],
      },
    ],
  },
]
