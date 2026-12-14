// docs/stations/sprint-run — "How the work runs itself": one page per sub-department that runs on the sprint chain
// (sprint maker → issue writer → prompt compiler → issue door), with that sub's own first real run as the case.
// Written 2026-12-12 from the first live runs (kun#378 for sales → outreach, kun#396 for marketing → social). kun#376.
import type { Block, Page, Text } from "../config.ts"
import { B, S, T } from "./helpers.ts"

/** What happened on a sub's first real run, and what it taught. */
export interface RunCase {
  issue: string
  happened: Text[]
  taught: Text[]
}

/** The sub's sprint as kun/departments/sprint.json has it: the goal, the epics with their stories, what done means and what is measured. */
export interface SprintPlan {
  number: number
  dates: Text
  goal: Text
  epics: { title: Text; stories: Text }[]
  done: Text[]
  metrics: Text[]
}

export const STANDARD_PROMPT: Block = {
  head: T("A standard prompt", "الأمر القياسي"),
  items: [
    T("Five parts, written as a comment on the issue: Task, Context, References, Constraints, Deliverable.", "خمسة أجزاء تُكتب تعليقاً على القضية: المهمة، والسياق، والمراجع، والقيود، والمُخرَج."),
    T("The constraints carry the department's rules: approved prices only, caps and quiet hours, no contact data, no sends, no deploys.", "القيود تحمل قواعد القسم: الأسعار المعتمدة فقط، والسقف وساعات الهدوء، وبلا بيانات اتصال، وبلا إرسال، وبلا نشر للإنتاج."),
    T("Green before push: the run stops at the first red test.", "الأخضر قبل الدفع: يتوقف التشغيل عند أول اختبار أحمر."),
  ],
}

export const sprintRunId = (parent: string) => `${parent}-sprint`

export const sprintRunPage = (parent: string, sub: Text, plan: SprintPlan, first: RunCase): Page => ({
  id: sprintRunId(parent),
  parent,
  title: T("Sprint", "السبرنت"),
  lead: T(
    `The ${sub.en} sprint plans, files and builds its own tasks. A talk becomes a sprint, the sprint becomes standard issues, each issue gets a standard prompt, and the issue door runs it. You set the direction and answer what only a person can.`,
    `سبرنت ${sub.ar} يخطط لمهامه ويقيّدها وينفذها وحده. يصير الحديث سبرنت، والسبرنت قضايا قياسية، ولكل قضية أمر قياسي، وباب القضايا يشغّلها. أنت تحدد الاتجاه وتجيب عمّا لا يجيبه إلا شخص.`,
  ),
  blocks: [
    {
      head: T(`Sprint ${plan.number}: ${plan.dates.en}`, `السبرنت ${plan.number}: ${plan.dates.ar}`),
      flow: [
        S("start", plan.goal.en, plan.goal.ar),
        ...plan.epics.map((e) => ({ ...S("step", e.title.en, e.title.ar), note: e.stories })),
        S("end", "Done when the list below is true", "ينتهي حين تصح القائمة أدناه"),
      ],
    },
    { head: T("Done means", "تعريف الإنجاز"), items: plan.done },
    { head: T("What is measured", "ما يُقاس"), items: plan.metrics },
    {
      head: T("From a talk to a commit", "من الحديث إلى الإيداع"),
      flow: [
        S("start", "You talk about the sub-department: what it should do and how you will know", "تتحدث عن القسم الفرعي: ماذا يفعل وكيف تعرف أنه نجح", "kun#376"),
        S("step", "The sprint maker writes its sprint: definition of done, metrics, epics, stories, tasks", "صانع السبرنت يكتب سبرنته: تعريف الإنجاز، والمقاييس، والملاحم، والقصص، والمهام", "kun#376"),
        S("step", "The issue writer files them as linked GitHub issues: epic → story → task", "كاتب القضايا يقيّدها قضايا مترابطة على GitHub: ملحمة ← قصة ← مهمة", "kun#376"),
        S("step", "The sprint job wakes when the Mac is free and takes the next open task of each enrolled sub", "مهمة السبرنت تستيقظ حين يكون الجهاز متفرغاً وتأخذ المهمة المفتوحة التالية لكل قسم فرعي مسجّل", "kun#376"),
        S("step", "The prompt compiler writes the task's prompt on the issue and labels it queue + auto", "مُعدّ الأوامر يكتب أمر المهمة على القضية ويضع عليها queue و auto", "kun#376"),
        S("ask", "Does the issue door let it run?", "هل يسمح باب القضايا بتشغيلها؟", "kun#376", undefined, [
          B("no", "لا", [S("end", "It waits, or is refused with the reason written on the issue", "تنتظر، أو تُرفض ويُكتب السبب على القضية")]),
          B("yes", "نعم", [S("step", "A headless Sonnet run does the task: at most 40 turns, 30 minutes", "تشغيل Sonnet بلا واجهة ينجز المهمة: 40 دورة و30 دقيقة على الأكثر")]),
        ]),
        S("ask", "Are the typecheck and every test green?", "هل التحقق من الأنواع وكل الاختبارات خضراء؟", undefined, undefined, [
          B("no", "لا", [S("end", "It commits nothing, leaves a progress note and reports on the issue", "لا يودع شيئاً، ويترك ملاحظة تقدم، ويكتب تقريره على القضية")]),
          B("yes", "نعم", [S("step", "It commits by explicit path, pushes to main and comments the evidence", "يودع بمسارات صريحة، ويدفع إلى main، ويكتب الدليل")]),
        ]),
        S("end", "The issue moves to review; the accept loop closes it on evidence", "تنتقل القضية إلى المراجعة، وحلقة القبول تغلقها بالدليل"),
      ],
    },
    {
      head: T("A standard issue", "القضية القياسية"),
      items: [
        T("Goal: one sentence of what is true when it is done.", "الهدف: جملة واحدة لما يصبح صحيحاً عند الإنجاز."),
        T("Definition of done: a checklist the run must tick.", "تعريف الإنجاز: قائمة يجب أن يكملها التشغيل."),
        T("Metric: what it moves. It names what is measured and is never read as an order.", "المقياس: ما الذي يحرّكه. يسمّي ما يُقاس ولا يُقرأ أمراً أبداً."),
        T("Formula and parent: the ready request it uses and the story it belongs to.", "الوصفة والأصل: الطلب الجاهز الذي تستعمله والقصة التي تنتمي إليها."),
        T("Labels: priority, type, department, sub, sprint, rate, for, and queue + auto.", "الوسوم: الأولوية، والنوع، والقسم، والقسم الفرعي، والسبرنت، والتقييم، والمسؤول، وqueue وauto."),
        T("A hidden fingerprint of the body. Edit the body and it loses auto: it then waits for your yes.", "بصمة مخفية للنص. عدّل النص فتفقد auto وتنتظر موافقتك."),
      ],
    },
    {
      head: T("When it runs", "متى يعمل"),
      items: [
        T("Auto (the default): a free check every 15 minutes. It works when you have been away 20 minutes, or at night (23:00–07:00).", "تلقائي (الافتراضي): فحص مجاني كل 15 دقيقة. يعمل إن غبت 20 دقيقة، أو في الليل (23:00–07:00)."),
        T("And only on mains power, online, with spare load and disk, and at least an hour after its last run.", "وفقط على الكهرباء، ومتصلاً، وبحمل وقرص متاحين، وبعد ساعة على الأقل من آخر تشغيل."),
        T("Or a fixed time a day, or every N hours. Change it in Jobs; no file is edited by hand.", "أو وقت ثابت في اليوم، أو كل N ساعات. غيّره من المهام دون تعديل ملف يدوياً."),
        T("One task per sub each time. The issue door checks every 30 minutes and runs at most 12 auto tasks a day.", "مهمة واحدة لكل قسم فرعي في كل مرة. وباب القضايا يفحص كل 30 دقيقة ويشغّل 12 مهمة تلقائية في اليوم على الأكثر."),
        T("The Issues tab shows only the issues filed from 2026-12-12 on.", "تبويبة القضايا تعرض فقط القضايا المقيّدة من 2026-12-12."),
      ],
    },
    {
      head: T(`The first run: ${first.issue}`, `التشغيل الأول: ${first.issue}`),
      items: first.happened,
    },
    { head: T("What the run taught", "ما علّمه التشغيل"), items: first.taught },
    {
      head: T("Its rules", "قواعده"),
      items: [
        T("Only issues the engine filed run without your yes. Anything a person files still waits for it.", "لا تعمل دون موافقتك إلا القضايا التي قيّدها المحرك. وما يقيّده شخص ينتظرها."),
        T("Publishing, deploying, paying, messaging a person and deleting data are refused and stay yours.", "النشر، ونشر الإنتاج، والدفع، ومراسلة شخص، وحذف البيانات تُرفض وتبقى لك."),
        T("A step only a person can do ends the run with one line for you to paste and the needs:human label.", "الخطوة التي لا يقوم بها إلا شخص تنهي التشغيل بسطر واحد تلصقه ووسم needs:human."),
        T("Headless runs never use Fable, the main model or the advisor.", "التشغيل بلا واجهة لا يستعمل Fable أبداً، لا نموذجاً رئيسياً ولا مستشاراً."),
      ],
    },
  ],
})
