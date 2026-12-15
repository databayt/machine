// docs/stations/compute/decisions — the log the owner edits: what is decided, proposed, open and rejected (databayt/machine#235).
// To change it: edit the arrays below, say what changed and why in the commit or in Discuss.
import type { Page } from "../../config.ts"
import { B, R, S, T } from "../helpers.ts"

const DECIDED = [
  T("2026-12-15 owner: wants Qwen4-35B for the team through the Kun app, on the team's own machines.", "2026-12-15 المالك: يريد Qwen4-35B للفريق عبر تطبيق Kun على أجهزتهم الخاصة."),
  T("2026-12-15 owner: hosted now, own servers later.", "2026-12-15 المالك: مستضاف الآن وخوادمنا لاحقاً."),
  T("2026-12-15 owner: test the 35B split across 16 GB laptops before building anything.", "2026-12-15 المالك: اختبار تقسيم 35B على حواسيب 16 GB قبل بناء أي شيء."),
  T("2026-12-15 owner: docs only for now. No code for compute is built yet.", "2026-12-15 المالك: وثائق فقط الآن. ولم يُبنَ بعد أي كود للحوسبة."),
]

const PROPOSED = [
  T("Not decided: a hosted spend limit of $10 a month, set on a kun gateway, for non-private work only.", "غير مقرر: سقف إنفاق مستضاف 10 دولارات شهرياً على بوابة kun للعمل غير الخاص فقط."),
  T("Not decided: the bar for the split test. A pass means a speed a coding agent can use; the number is not set.", "غير مقرر: معيار اختبار التقسيم. النجاح سرعة يستطيع وكيل البرمجة استخدامها، والرقم غير محدد."),
  T("Not decided: a short-lived token valid for the model routes only, so an agent never holds the machine token.", "غير مقرر: رمز قصير العمر صالح لمسارات النماذج فقط حتى لا يحمل الوكيل رمز الجهاز."),
]

const OPEN = [
  T("Hosted spend: yes or no?", "الإنفاق على المستضاف: نعم أم لا؟"),
  T("Which hardware to buy, if any, and when?", "أي عتاد نشتري، إن اشترينا، ومتى؟"),
  T("How many data-center machines do we have, and on what network?", "كم جهازاً في مركز البيانات لدينا، وعلى أي شبكة؟"),
  T("Which laptops lend time?", "أي الحواسيب تعير وقتها؟"),
  T("Which jobs do we add to the pool?", "أي المهام نضيفها إلى التجميع؟"),
  T("Who pays?", "من يدفع؟"),
]

const MAKE = [
  S("start", "An open question", "سؤال مفتوح"),
  S("step", "Discuss it on the page's Discuss line", "ناقشوه في سطر النقاش في الصفحة"),
  S("ask", "Is it decided?", "هل تقرر؟", undefined, undefined, [
    B("yes", "نعم", [S("end", "Add it under Decided with the date and who chose", "أضيفوه تحت «مقرر» مع التاريخ ومن اختار")]),
    B("no", "لا", [S("end", "Keep it under Open", "أبقوه تحت «مفتوح»")]),
  ]),
]

export const DECISIONS: Page = {
  id: "compute-decisions",
  parent: "compute",
  title: T("Decisions", "القرارات"),
  lead: T(
    "The log of what is decided, proposed, open and rejected for Compute. The owner edits it. Each decision has a date and says who made it.",
    "سجل ما تقرر وما اقتُرح وما بقي مفتوحاً وما رُفض في الحوسبة. يحرره المالك. لكل قرار تاريخ ويذكر من اتخذه.",
  ),
  blocks: [
    { head: T("How a decision gets made", "كيف يُتخذ القرار"), flow: MAKE },
    {
      head: T("How to use this page", "كيف تستخدم هذه الصفحة"),
      items: [
        T("Edit the arrays in src/components/docs/stations/compute/decisions.ts. Move an item between Proposed, Open, Decided and Rejected.", "عدّل المصفوفات في src/components/docs/stations/compute/decisions.ts. وانقل البند بين مقترح ومفتوح ومقرر ومرفوض."),
        T("Write the date and who decided, and say what changed and why in the commit message.", "اكتب التاريخ ومن قرر، وبيّن ما تغيّر ولماذا في رسالة الحفظ."),
        T("Use Discuss at the bottom to talk it through first.", "استخدم النقاش في أسفل الصفحة لتتحدثوا فيه أولاً."),
      ],
    },
    { head: T("Decided", "مقرر"), items: DECIDED },
    { head: T("Proposed (not decided)", "مقترح (غير مقرر)"), items: PROPOSED },
    { head: T("Open", "مفتوح"), items: OPEN },
    { head: T("Rejected", "مرفوض"), items: [T("None yet.", "لا شيء بعد.")] },
    {
      head: T("Where it stands", "أين وصلنا"),
      track: [
        R("The Discuss view", "عرض النقاش", "machine#235", "works"),
        R("These Compute docs pages", "صفحات وثائق الحوسبة هذه", "machine#235", "works"),
        R("Anything that runs a model for the team: nothing is built", "أي شيء يشغّل نموذجاً للفريق: لم يُبنَ شيء", "machine#235", "planned"),
      ],
    },
    { discuss: true },
  ],
}
