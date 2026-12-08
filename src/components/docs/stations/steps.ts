// docs/steps — a station of the orderchain.
import type { Page } from "../config.ts"
import { B, C, R, S, T } from "./helpers.ts"

export const STEPS: Page[] = [
  {
    id: "order-steps",
    parent: "order",
    title: T("Steps", "الخطوات"),
    lead: T(
      "A step is the smallest piece of work the chain tracks, and it is always a GitHub issue. The accept loop closes it when its evidence holds.",
      "الخطوة أصغر قطعة عمل تتتبعها السلسلة، وهي دائماً قضية على GitHub. وتغلقها حلقة القبول حين يثبت دليلها.",
    ),
    blocks: [
      {
        head: T("Two kinds of step", "نوعان من الخطوات"),
        cards: [
          C("order-steps-plan", "ListChecks", "A step of a plan Gabriel made.", "خطوة من خطة وضعها جبريل."),
          C("order-steps-long", "Hourglass", "A step of a long run toward a goal.", "خطوة من تشغيل طويل نحو هدف."),
        ],
      },
      {
        head: T("From an issue to a closed step", "من القضية إلى الخطوة المغلقة"),
        flow: [
          S("start", "A step is opened as an issue", "تُفتح الخطوة كقضية"),
          S("step", "It runs, one at a time, and leaves evidence on the issue", "تعمل، واحدة في كل مرة، وتترك دليلها على القضية"),
          S("step", "A finished run waits in review", "التشغيل المنتهي ينتظر في المراجعة"),
          S("ask", "Does the evidence hold?", "هل يثبت الدليل؟", undefined, undefined, [
            B("yes", "نعم", [S("end", "The step closes with a verdict comment", "تُغلق الخطوة بتعليق حكم")]),
            B("no", "لا", [S("fail", "It is held, and the verdict names what is missing", "تُحجز، ويسمّي الحكم ما ينقص")]),
          ]),
        ],
      },
      {
        head: T("In and out", "المدخل والمخرج"),
        items: [
          T("In: a plan from Gabriel, or a checklist from a long run.", "المدخل: خطة من جبريل، أو قائمة من تشغيل طويل."),
          T("Out: an evidence comment and a row in the run log, with the reason when a run fails.", "المخرج: تعليق دليل وصف في سجل التشغيل، مع السبب حين يفشل التشغيل."),
          T("When the evidence holds: a closed step, a verdict comment, then a closed parent.", "حين يثبت الدليل: خطوة مغلقة وتعليق حكم ثم أب مغلق."),
          T("Plan steps open in public repos, after the public guard checks them.", "تُفتح خطوات الخطة في مستودعات عامة بعد أن يفحصها الحارس العام."),
        ],
      },
      {
        head: T("Not finished yet", "ما لم يكتمل بعد"),
        track: [R("The accept loop is not scheduled. Scheduling it needs the owner's yes.", "حلقة القبول غير مجدولة. وجدولتها تحتاج موافقة المالك.", "kun#253", "gap")],
      },
    ],
  },
  {
    id: "order-steps-plan",
    parent: "order-steps",
    title: T("A plan step", "خطوة خطة"),
    lead: T(
      "Gabriel opens a plan step under a plan issue. It runs when gabriel plan next picks it, one at a time, at most 2 at once.",
      "يفتح جبريل خطوة الخطة تحت قضية الخطة. وتعمل حين يختارها gabriel plan next، واحدة في كل مرة، واثنتان كحد أقصى معاً.",
    ),
    blocks: [
      {
        head: T("Start to finish", "من البداية إلى النهاية"),
        flow: [
          S("start", "Opened in dependency order", "تُفتح بترتيب الاعتماديات"),
          S("step", "Gabriel picks the first ready step, by number", "يختار جبريل أول خطوة جاهزة بالرقم"),
          S("step", "It runs headless on its lane, labelled in progress", "تعمل بلا واجهة على مسارها، موسومة قيد التنفيذ"),
          S("step", "Evidence: a comment with the answer and the cost", "الدليل: تعليق بالإجابة والتكلفة"),
          S("step", "A finished run is labelled for review", "التشغيل المنتهي يُوسم للمراجعة"),
          S("ask", "Does accept find the evidence holds?", "هل يجد القبول أن الدليل يثبت؟", undefined, undefined, [
            B("yes", "نعم", [S("step", "The step closes as completed, with a verdict comment", "تُغلق الخطوة مكتملةً بتعليق حكم")]),
            B("no", "لا", [S("fail", "It is held, and the verdict names what is missing", "تُحجز، ويسمّي الحكم ما ينقص")]),
          ]),
          S("end", "When the last step closes, the next maintain tick closes the parent", "حين تُغلق آخر خطوة، تغلق نبضة الصيانة التالية الأب"),
        ],
      },
      {
        head: T("What a plan step carries", "ما تحمله خطوة الخطة"),
        items: [
          T("It is an issue under the plan issue, with its department and who it is for.", "هي قضية تحت قضية الخطة، مع قسمها ولمن هي."),
          T("It is opened once only, and linked to its parent as a sub-issue.", "تُفتح مرة واحدة فقط، وترتبط بأبيها كقضية فرعية."),
          T("Its points count as a person's work, through the accept loop.", "وتُحتسب نقاطها كعمل شخص، عبر حلقة القبول."),
        ],
      },
      {
        head: T("How it runs", "كيف تعمل"),
        items: [
          T("A step is ready when it is open, not held for the owner, not running or in review, and its dependencies are closed.", "تكون الخطوة جاهزة حين تكون مفتوحة وغير محجوزة للمالك وليست قيد التشغيل أو المراجعة، واعتمادياتها مغلقة."),
          T("The run commits with a reference to the step, and ticks the Acceptance box only once it holds.", "يودع التشغيل بإشارة إلى الخطوة، ولا يؤشّر خانة القبول إلا حين تتحقق."),
          T("A run that did not finish stays open for the next try.", "والتشغيل غير المنتهي يبقى مفتوحاً للمحاولة التالية."),
        ],
      },
      {
        head: T("What accept checks", "ما يتحقق منه القبول"),
        items: [
          T("Every Acceptance box is ticked.", "كل خانات القبول مؤشَّرة."),
          T("A commit or a run receipt points to the step.", "إيداع أو إيصال تشغيل يشير إلى الخطوة."),
          T("The latest commit's checks are green.", "وفحوص آخر إيداع خضراء."),
        ],
      },
    ],
  },
  {
    id: "order-steps-long",
    parent: "order-steps",
    title: T("A long-run step", "خطوة تشغيل طويل"),
    lead: T(
      "A long run works toward a goal one step at a time. Each step is a line on the long issue and, where allowed, an issue of its own.",
      "التشغيل الطويل يمضي نحو هدف خطوة بعد خطوة. وكل خطوة سطر في قضية long، وقضية مستقلة حيث يُسمح.",
    ),
    blocks: [
      {
        head: T("How a long run goes", "كيف يجري التشغيل الطويل"),
        flow: [
          S("start", "The long loop plans the goal into a Steps checklist", "تخطّط الحلقة الطويلة الهدف في قائمة خطوات"),
          S("step", "Each open step also gets a sub-issue", "تحصل كل خطوة مفتوحة أيضاً على قضية فرعية"),
          S("step", "The step runs, and the evidence goes on both issues", "تعمل الخطوة، ويُكتب الدليل على القضيتين"),
          S("ask", "Did the step pass?", "هل نجحت الخطوة؟", undefined, undefined, [
            B("yes", "نعم", [S("step", "Its box is ticked and the sub-issue closes", "تُؤشَّر خانتها وتُغلق القضية الفرعية")]),
            B("no", "لا", [S("fail", "It stays open with the failure note", "تبقى مفتوحة مع ملاحظة الفشل")]),
          ]),
          S("end", "When every box is ticked, the long issue closes with a summary", "حين تُؤشَّر كل الخانات تُغلق قضية long بملخص"),
        ],
      },
      {
        head: T("What a long-run step carries", "ما تحمله خطوة التشغيل الطويل"),
        items: [
          T("It is not scored, because its label is a machine label.", "ولا تُحتسب نقاطها، لأن وسمها وسم آلي."),
          T("A closed machine child counts as evidence for its parent, and is never judged itself.", "الابن الآلي المغلق يُعدّ دليلاً لأبيه، ولا يُحكم عليه هو نفسه."),
        ],
      },
      {
        head: T("Good to know", "للعلم"),
        items: [
          T("A person may write the checklist too. You may reorder or edit it, because a pass ticks a box by its text.", "يجوز أن يكتب القائمة شخص أيضاً. ويجوز لك ترتيبها أو تعديلها، لأن النجاح يؤشّر الخانة بنصها."),
          T("No sub-issue is made if the run is private outside the private repo, or a step fails the public guard. The checklist alone carries on.", "لا تُنشأ قضية فرعية إن كان التشغيل خاصاً خارج المستودع الخاص، أو فشلت الخطوة أمام الحارس العام. وتكمل القائمة وحدها."),
          T("A free agent that fails a step twice gets one try on Claude. A second failure stops the run so it can be resumed.", "الوكيل المجاني الذي يفشل في خطوة مرتين يحصل على محاولة واحدة على Claude. والفشل الثاني يوقف التشغيل ليُستأنف."),
        ],
      },
    ],
  },
]
