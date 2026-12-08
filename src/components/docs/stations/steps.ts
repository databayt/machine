// docs/steps — a station of the orderchain.
import type { Page } from "../config.ts"
import { S, T } from "./helpers.ts"

export const STEPS: Page[] = [
  {
    id: "order-steps",
    parent: "order",
    title: T("Steps", "الخطوات"),
    lead: T(
      "A step is the smallest piece of work the chain tracks, and it is always a GitHub issue. Every step carries a kun block, its labels and its evidence, and the accept loop closes it when the evidence holds.",
      "الخطوة أصغر قطعة عمل تتتبعها السلسلة، وهي دائماً قضية على GitHub. وتحمل كل خطوة كتلة kun وأوسامها ودليلها، وتغلقها حلقة القبول حين يثبت الدليل.",
    ),
    blocks: [
      {
        head: T("Two kinds of step", "نوعان من الخطوات"),
        items: [
          T("A plan step comes from a plan Gabriel made. A person's ask becomes a plan issue, and each of its steps is an issue under it.", "خطوة الخطة تأتي من خطة وضعها جبريل. يصبح طلب الشخص قضية خطة، وتصير كل خطوة منها قضية تحتها."),
          T("A long-run step comes from a long run, which works through a goal one step at a time.", "وخطوة التشغيل الطويل تأتي من تشغيل طويل يمضي في هدف خطوة بعد خطوة."),
        ],
      },
      {
        head: T("In and out", "المدخل والمخرج"),
        items: [
          T("In: a validated plan from Gabriel, or a checklist from a long run.", "المدخل: خطة موثَّقة من جبريل، أو قائمة من تشغيل طويل."),
          T("Out, at the run: an evidence comment and a run row in ~/.claude/logs/runs.jsonl (job, lane, model, tokens, status and, since kun dd22792, why a run failed).", "المخرج عند التشغيل: تعليق دليل وصف تشغيل في ~/.claude/logs/runs.jsonl (المهمة والمسار والنموذج والرموز والحالة، ومنذ kun dd22792 سبب فشل التشغيل)."),
          T("Out, when the evidence holds: a closed step, a verdict comment, then a closed parent.", "المخرج حين يثبت الدليل: خطوة مغلقة وتعليق حكم ثم أب مغلق."),
        ],
      },
      {
        head: T("Status and open items", "الحال والمفتوح"),
        items: [
          T("gabriel score --days 30 on 2026-12-05: 2 order-steps opened, 2 closed, none open, no needs-owner waiting, no stuck plan.", "gabriel score --days 30 في 2026-12-05: فُتحت خطوتان وأُغلقتا، ولا شيء مفتوح، ولا needs-owner ينتظر، ولا خطة عالقة."),
          T("Run ledger: until dd22792 every failed run read 'claude exit 1'. The scheduled seek:ats job failed 182 times in 7 days at about 9 seconds each, and nothing said why. New rows carry the reason, for example 'claude exit 1: Credit balance is too low'.", "سجل التشغيل: حتى dd22792 كان كل تشغيل فاشل يُقرأ «claude exit 1». وفشلت مهمة seek:ats المجدولة 182 مرة في 7 أيام بنحو 9 ثوانٍ لكل مرة، ولم يقل شيء السبب. وتحمل الصفوف الجديدة السبب، مثل «claude exit 1: Credit balance is too low»."),
          T("Fixed: long-run steps were checklist lines, not issues (kun 9ab4cbd, kun#272). A failed run recorded no reason (kun dd22792). A plan step's Acceptance box was never ticked, so accept would hold every step (kun#272).", "أُصلح: كانت خطوات التشغيل الطويل أسطر قائمة لا قضايا (kun 9ab4cbd وkun#272). ولم يسجَّل سبب للتشغيل الفاشل (kun dd22792). ولم تكن خانة القبول لخطوة الخطة تُؤشَّر، فكان القبول يحجز كل خطوة (kun#272)."),
          T("Open: the accept loop has no schedule. See the Ledger page.", "مفتوح: حلقة القبول بلا جدول. انظر صفحة السجل."),
          T("By design: every plan step is opened in public repos, after the public guard checks it.", "بالتصميم: تُفتح كل خطوات الخطة في مستودعات عامة بعد أن يفحصها الحارس العام."),
        ],
      },
    ],
  },
  {
    id: "order-steps-plan",
    parent: "order-steps",
    title: T("A plan step", "خطوة خطة"),
    lead: T(
      "Gabriel opens a plan step under a plan issue (key plan-<sha10>). It runs when gabriel plan next picks it, one at a time, at most 2 at once.",
      "يفتح جبريل خطوة الخطة تحت قضية الخطة (المفتاح plan-<sha10>). وتعمل حين يختارها gabriel plan next، واحدة في كل مرة، واثنتان كحد أقصى معاً.",
    ),
    blocks: [
      {
        head: T("What a plan step carries", "ما تحمله خطوة الخطة"),
        items: [
          T("Labels: order-step, dept:, sub:, for:, and needs-owner when it is held.", "الأوسام: order-step وdept: وsub: وfor:، وneeds-owner عند حجزها."),
          T("The kun block reads parent, step, depends, lane, formula and repo.", "وتقرأ كتلة kun: parent وstep وdepends وlane وformula وrepo."),
          T("It is scored, as a person's work, through the accept loop.", "وتُحتسب نقاطها، كعمل شخص، عبر حلقة القبول."),
          T("ensure.mjs opens it, idempotent by --key, so the same step is never opened twice. --parent links it as a native GitHub sub-issue. If the link fails, the parent field in the kun block still names the parent, and the failure is logged, not raised.", "تفتحها ensure.mjs، وهي متساوية الأثر بحسب --key فلا تُفتح الخطوة نفسها مرتين. ويربطها --parent كقضية فرعية أصلية في GitHub. وإن فشل الربط يبقى حقل parent في كتلة kun يسمّي الأب، ويُسجَّل الفشل ولا يُرفع."),
        ],
      },
      {
        head: T("Start to finish", "من البداية إلى النهاية"),
        flow: [
          S("start", "Opened, in dependency order, so a step's depends names real issue numbers.", "تُفتح بترتيب الاعتماديات، فتسمّي depends أرقام قضايا حقيقية."),
          S("step", "Picked by gabriel plan next: the lowest-numbered step that is open, not needs-owner, not running, not in review, and whose dependencies are all closed.", "تُختار بـ gabriel plan next: أقل الخطوات رقماً التي تكون مفتوحة وليست needs-owner ولا قيد التشغيل ولا قيد المراجعة وكل اعتمادياتها مغلقة."),
          S("sub", "Run: labelled in-progress and run headless on its lane as job plan:<ref>. The task names the formula file and the department's rules. It tells the run to commit with Refs databayt/<repo>#<n> and to tick the Acceptance box only once the acceptance holds.", "تعمل: توسم in-progress وتعمل بلا واجهة على مسارها بالمهمة plan:<ref>. وتسمّي المهمة ملف الصيغة وقواعد القسم. وتطلب من التشغيل أن يودع بـ Refs databayt/<repo>#<n> وألا يؤشّر خانة القبول إلا حين يثبت القبول."),
          S("document", "Evidence: a comment with the run's answer, then the lane, models, turns and cost. The commit that did the work names the step.", "الدليل: تعليق بإجابة التشغيل، ثم المسار والنماذج والأدوار والتكلفة. والإيداع الذي أنجز العمل يسمّي الخطوة."),
          S("step", "Review: a finished run is labelled status:review. A run that did not finish stays open and unlabelled for the next try.", "المراجعة: يُوسم التشغيل المنتهي بـ status:review. والتشغيل غير المنتهي يبقى مفتوحاً بلا وسم للمحاولة التالية."),
          S("step", "Accept: accept.mjs checks the Acceptance boxes, a commit that references the step, and green CI. Then it closes the step as completed with a verdict comment, or holds it and names what is missing.", "القبول: يتحقق accept.mjs من خانات القبول ومن إيداع يشير إلى الخطوة ومن أن CI أخضر. ثم يغلق الخطوة مكتملةً بتعليق حكم، أو يحجزها ويسمّي ما ينقص."),
          S("end", "Parent: when the last step closes, the next maintain tick's plan sweep closes the parent.", "الأب: حين تُغلق آخر خطوة، يغلق plan sweep في نبضة الصيانة التالية الأب."),
        ],
      },
      {
        head: T("What accept checks", "ما يتحقق منه القبول"),
        items: [
          T("Every Acceptance box is ticked.", "كل خانات القبول مؤشَّرة."),
          T("A commit on the default branch references the step, or there is a run receipt, or a closed machine child names it.", "إيداع في الفرع الافتراضي يشير إلى الخطوة، أو يوجد إيصال تشغيل، أو يسمّيها ابن آلي مغلق."),
          T("The latest referencing commit's CI is green.", "وCI لآخر إيداع يشير إليها أخضر."),
        ],
      },
    ],
  },
  {
    id: "order-steps-long",
    parent: "order-steps",
    title: T("A long-run step", "خطوة تشغيل طويل"),
    lead: T(
      "kun-long (dispatch/long.mjs) opens a long-run step under the long issue, which is the goal (key long-<repo>-<n>-s<k>). It runs in the long loop, one at a time.",
      "يفتح kun-long (dispatch/long.mjs) خطوة التشغيل الطويل تحت قضية long، أي الهدف (المفتاح long-<repo>-<n>-s<k>). وتعمل في الحلقة الطويلة، واحدة في كل مرة.",
    ),
    blocks: [
      {
        head: T("What a long-run step carries", "ما تحمله خطوة التشغيل الطويل"),
        items: [
          T("Labels: long-step plus the type and department labels.", "الأوسام: long-step مع وسمَي النوع والقسم."),
          T("It is not scored, because long-step is a machine label.", "ولا تُحتسب نقاطها، لأن long-step وسم آلي."),
          T("The accept loop counts a closed child with a machine label (dispatch, long, long-step, queue) as evidence for its parent. It never judges the child itself.", "وتعدّ حلقة القبول الابن المغلق ذا الوسم الآلي (dispatch وlong وlong-step وqueue) دليلاً لأبيه. ولا تحكم على الابن نفسه."),
        ],
      },
      {
        head: T("How a run goes", "كيف يجري التشغيل"),
        items: [
          T("The long loop plans the goal into a Steps checklist on the long issue. A person may write it too.", "تخطّط الحلقة الطويلة الهدف في قائمة Steps على قضية long. ويجوز أن يكتبها شخص أيضاً."),
          T("Since kun 9ab4cbd each open step also gets a sub-issue, unless the run is private outside the private repo or a step's text fails the public guard. Then the run says so once and goes on with the checklist alone.", "ومنذ kun 9ab4cbd تحصل كل خطوة مفتوحة أيضاً على قضية فرعية، إلا إن كان التشغيل خاصاً خارج المستودع الخاص أو فشل نص الخطوة أمام الحارس العام. عندها يقول التشغيل ذلك مرة ويكمل بالقائمة وحدها."),
          T("Each attempt's evidence goes on the long issue and on the step's sub-issue.", "يُكتب دليل كل محاولة على قضية long وعلى القضية الفرعية للخطوة."),
          T("A pass ticks the checklist box (by text, so you may reorder or edit the list) and closes the sub-issue. A failure leaves it open with the failure note.", "والنجاح يؤشّر خانة القائمة (بالنص، فيجوز لك إعادة ترتيب القائمة أو تعديلها) ويغلق القضية الفرعية. والفشل يتركها مفتوحة مع ملاحظة الفشل."),
        ],
      },
      {
        head: T("When a step fails", "عند فشل خطوة"),
        lines: [
          T("A free agent that fails a step twice gets one try on Claude (the build lane). A second failure stops the run so it can be resumed.", "الوكيل المجاني الذي يفشل في خطوة مرتين يحصل على محاولة واحدة على Claude (مسار البناء). والفشل الثاني يوقف التشغيل ليُستأنف."),
          T("When every box is ticked, the long issue closes with a summary and the commits since the start.", "وحين تُؤشَّر كل الخانات تُغلق قضية long بملخص والإيداعات منذ البداية."),
        ],
      },
    ],
  },
]
