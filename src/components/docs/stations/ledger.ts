// docs/ledger — a station of the orderchain.
import type { Page } from "../config.ts"
import { B, C, R, S, T } from "./helpers.ts"

export const LEDGER: Page[] = [
  {
    id: "order-ledger",
    parent: "order",
    title: T("Ledger", "السجل"),
    lead: T(
      "The ledger closes the loop: accept closes an issue only when its evidence holds, score gives points to the person who did it, and learning teaches the gate. Learning feeds back to the gate, the dashed arrow on the chain.",
      "يغلق السجل الحلقة: القبول لا يغلق قضية إلا حين يثبت دليلها، والاحتساب يمنح نقاطاً لمن أنجزها، والتعلّم يعلّم البوابة. ويعود التعلّم إلى البوابة، وهو السهم المتقطع في السلسلة.",
    ),
    blocks: [
      {
        head: T("Inside the ledger", "داخل السجل"),
        cards: [
          C("order-ledger-accept", "BadgeCheck", "Closes an issue only on evidence.", "يغلق القضية بالدليل فقط."),
          C("order-ledger-learn", "BookOpen", "Teaches the gate new words.", "يعلّم البوابة كلمات جديدة."),
          C("order-ledger-scorecard", "Gauge", "One read-only view of the whole chain.", "نظرة واحدة للقراءة فقط على السلسلة كلها."),
        ],
      },
      {
        head: T("From finished work to points", "من العمل المنتهي إلى النقاط"),
        flow: [
          S("start", "Work is done and its issue waits in review", "انتهى العمل وقضيته تنتظر في المراجعة"),
          S("step", "Accept checks the evidence", "يفحص القبول الدليل"),
          S("ask", "Does it hold?", "هل يثبت؟", undefined, undefined, [
            B("yes", "نعم", [S("end", "The issue closes, and score gives points to who did it", "تُغلق القضية، ويمنح الاحتساب نقاطاً لمن أنجزها")]),
            B("no", "لا", [S("fail", "Held: the verdict names what is missing", "تُحجز: ويسمّي الحكم ما ينقص")]),
          ]),
        ],
      },
      {
        head: T("Good to know", "للعلم"),
        items: [
          T("Learning runs on its own every maintain tick. It teaches the gate new words and routing fixes.", "يعمل التعلّم وحده في كل نبضة صيانة. ويعلّم البوابة كلمات جديدة وتصحيحات توجيه."),
          T("Every send in the app is written to a ledger on this computer.", "كل إرسال في التطبيق يُكتب في سجل على هذا الجهاز."),
          T("While the app runs, new lines go to Kun every minute, with credentials hidden.", "وما دام التطبيق يعمل تُرسل الأسطر الجديدة إلى كن كل دقيقة، مع حجب بيانات الاعتماد."),
          T("The scorecard gives one read-only view of the whole chain.", "وتعطي لوحة النتائج نظرة واحدة للقراءة فقط على السلسلة كلها."),
        ],
      },
      {
        head: T("Not finished yet", "ما لم يكتمل بعد"),
        track: [
          R("The accept loop is not scheduled. Scheduling it needs the owner's yes.", "حلقة القبول غير مجدولة. وجدولتها تحتاج موافقة المالك.", "kun#253", "gap"),
          R("The scheduled job seek:ats fails every run.", "المهمة المجدولة seek:ats تفشل في كل تشغيل.", "kun#273", "gap"),
          R("Fable answers two scheduled jobs that ask for sonnet.", "يجيب Fable عن مهمتين مجدولتين تطلبان sonnet.", "kun#260", "gap"),
        ],
      },
    ],
  },
  {
    id: "order-ledger-accept",
    parent: "order-ledger",
    title: T("Accept and score", "القبول والاحتساب"),
    lead: T(
      "Accept closes an issue only when its evidence holds. Score then gives points to the person who did the work, and runs with accept.",
      "لا يغلق القبول قضية إلا حين يثبت دليلها. ثم يمنح الاحتساب نقاطاً لمن أنجز العمل، ويعمل مع القبول.",
    ),
    blocks: [
      {
        head: T("Pass or hold", "نجاح أو حجز"),
        flow: [
          S("start", "An issue is in review", "قضية قيد المراجعة"),
          S("ask", "Does a challenge label sit on it?", "هل عليها وسم challenge؟", undefined, undefined, [
            B("yes", "نعم", [S("end", "The issue waits", "تنتظر القضية")]),
            B("no", "لا", [
              S("step", "Every Acceptance box must be ticked", "يجب أن تكون كل خانات القبول مؤشَّرة"),
              S("step", "A commit, a run receipt or a closed machine child must point to it", "يجب أن يشير إليها إيداع أو إيصال تشغيل أو ابن آلي مغلق"),
              S("step", "The latest commit's checks must be green", "يجب أن تكون فحوص آخر إيداع خضراء"),
              S("ask", "Does everything hold?", "هل يثبت كل شيء؟", undefined, undefined, [
                B("yes", "نعم", [S("end", "PASS: a verdict comment, and the issue closes as completed", "PASS: تعليق حكم، وتُغلق القضية كمكتملة")]),
                B("no", "لا", [S("fail", "HOLD: the verdict names the missing piece", "HOLD: يسمّي الحكم ما ينقص")]),
              ]),
            ]),
          ]),
        ],
      },
      {
        head: T("What accept judges", "على ماذا يحكم القبول"),
        items: [
          T("Every open issue in review across databayt. Issues closed by a Closes commit with no verdict are reopened and judged first.", "كل قضية مفتوحة قيد المراجعة في databayt. والقضايا التي أغلقها إيداع Closes دون حكم تُعاد فتحها ويُحكم عليها أولاً."),
          T("Issues with a machine label are never judged. They credit their parent and never score.", "القضايا ذات الوسم الآلي لا يُحكم عليها. بل تنسب الفضل لأبيها ولا تُحتسب نقاطها."),
          T("You run it by hand or from a session.", "تشغّله يدوياً أو من جلسة."),
        ],
      },
      {
        head: T("Score", "الاحتساب"),
        items: [
          T("An accepted issue gives its rate (1, 2, 3, 5 or 8) to the person it is for.", "تمنح القضية المقبولة قيمتها (1 أو 2 أو 3 أو 5 أو 8) للشخص المعني بها."),
          T("Points come after a 48-hour challenge window, or at once when the department lead accepts it.", "تُمنح النقاط بعد نافذة تحدٍّ مدتها 48 ساعة، أو فوراً حين يقبلها قائد القسم."),
          T("A proof line, chained to the earlier ones, is added to the year's ledger file.", "ويُضاف إلى ملف سجل السنة سطر إثبات متسلسل مع الأسطر السابقة."),
        ],
      },
      {
        head: T("Not finished yet", "ما لم يكتمل بعد"),
        track: [R("Accept is not scheduled, so issues wait in review until someone runs it.", "القبول غير مجدول، فتنتظر القضايا في المراجعة حتى يشغّله أحد.", "kun#253", "gap")],
      },
    ],
  },
  {
    id: "order-ledger-learn",
    parent: "order-ledger",
    title: T("Learning", "التعلّم"),
    lead: T(
      "Learning reads history, the ledger and the packs, and writes the vocabulary the gate reads. It runs on every maintain tick.",
      "يقرأ التعلّم التاريخ والسجل والحزم ويكتب المفردات التي تقرؤها البوابة. ويعمل في كل نبضة صيانة.",
    ),
    blocks: [
      {
        head: T("Each maintain tick", "في كل نبضة صيانة"),
        flow: [
          S("start", "The maintain tick starts learning", "تبدأ نبضة الصيانة التعلّم"),
          S("step", "It reads the history, the ledger and the packs, with no tokens", "يقرأ التاريخ والسجل والحزم، بلا رموز"),
          S("step", "Prompts that look like secrets are dropped before counting", "تُسقَط الطلبات التي تشبه الأسرار قبل العدّ"),
          S("step", "It refreshes the phrases, typo fixes, intents and hotwords", "يحدّث العبارات وتصحيح الأخطاء والنوايا والكلمات الصوتية"),
          S("ask", "Is there a new misroute rule?", "هل توجد قاعدة توجيه خاطئ جديدة؟", undefined, undefined, [
            B("yes", "نعم", [S("step", "It waits as a decision until a person approves", "تنتظر كقرار حتى يوافق شخص")]),
            B("no", "لا", [S("step", "The routing rules stay as they are", "تبقى قواعد التوجيه كما هي")]),
          ]),
          S("end", "The gate reads the new vocabulary", "تقرأ البوابة المفردات الجديدة"),
        ],
      },
      {
        head: T("What it writes", "ما الذي يكتبه"),
        items: [
          T("Phrases that keep landing in one department.", "عبارات تقع باستمرار في قسم واحد."),
          T("Typo fixes: a rare word next to a frequent look-alike.", "تصحيح الأخطاء: كلمة نادرة بجانب شبيهة شائعة."),
          T("Misroutes: the same text re-sent within 10 minutes to another department.", "التوجيه الخاطئ: النص نفسه أُعيد إرساله خلال 10 دقائق إلى قسم آخر."),
          T("Intents and hotwords: common first lines with secrets hidden, and words voice should listen for.", "النوايا والكلمات الصوتية: الأسطر الأولى الشائعة بعد حجب الأسرار، وكلمات يجب أن يصغي إليها الصوت."),
        ],
      },
      {
        head: T("Who reads it", "من يقرؤه"),
        items: [
          T("The app's gate and the terminal router read it. A phrase adds its weight, a single learned word at most 3.", "تقرؤه بوابة التطبيق وموجّه الطرفية. وتضيف العبارة وزنها، والكلمة المفردة 3 كحد أقصى."),
          T("A misroute phrase takes 3 from the wrong department.", "وتأخذ عبارة التوجيه الخاطئ 3 من القسم الخطأ."),
          T("A routing rule never changes without a person: old misroute rules are kept, and a new one needs approval.", "ولا تتغير قاعدة توجيه دون شخص: تبقى القواعد القديمة، والجديدة تحتاج موافقة."),
        ],
      },
    ],
  },
  {
    id: "order-ledger-scorecard",
    parent: "order-ledger",
    title: T("The scorecard", "لوحة النتائج"),
    lead: T(
      "The scorecard reads everything and writes nothing. It is read-only, costs zero tokens, and runs on request.",
      "تقرأ لوحة النتائج كل شيء ولا تكتب شيئاً. وهي للقراءة فقط وبلا رموز، وتعمل عند الطلب.",
    ),
    blocks: [
      {
        head: T("From a request to the numbers", "من الطلب إلى الأرقام"),
        flow: [
          S("start", "You run gabriel score", "تشغّل gabriel score"),
          S("step", "It reads the issues, the run log and the prompt ledger", "يقرأ القضايا وسجل التشغيل وسجل الطلبات"),
          S("step", "It sums them into four sections", "يجمعها في أربعة أقسام"),
          S("end", "You read the numbers, and nothing was written", "تقرأ الأرقام، ولم يُكتب شيء"),
        ],
      },
      {
        head: T("Four sections", "أربعة أقسام"),
        items: [
          T("Doors: how many asks came through each door.", "الأبواب: كم طلباً دخل من كل باب."),
          T("Gate: how well it placed messages, by department. Target: 80% or more.", "البوابة: مدى جودة توجيه الرسائل لكل قسم. الهدف: 80% فأكثر."),
          T("Runs: a person's asks apart from scheduled jobs. Targets: chain failure 10% or less, no Fable runs.", "التشغيلات: طلبات الأشخاص منفصلة عن المهام المجدولة. الهدفان: فشل السلسلة 10% فأقل، ولا تشغيلات Fable."),
          T("Steps: what is open, running or in review, and the oldest wait for the owner. Target: 48 hours or less.", "الخطوات: ما هو مفتوح أو قيد التنفيذ أو المراجعة، وأقدم انتظار للمالك. الهدف: 48 ساعة فأقل."),
        ],
      },
      {
        head: T("Read-only checks", "فحوص للقراءة فقط"),
        items: [
          T("Add --days N to gabriel score for a period.", "أضف --days N إلى gabriel score لفترة محددة."),
          T("Accept and learning each have a dry run that shows what they would do.", "للقبول والتعلّم تشغيل تجريبي يُظهر ما سيفعلانه."),
        ],
      },
      {
        head: T("Not finished yet", "ما لم يكتمل بعد"),
        track: [
          R("The scheduled job seek:ats fails every run, which lifts the jobs failure rate.", "المهمة المجدولة seek:ats تفشل في كل تشغيل، فترفع نسبة فشل المهام.", "kun#273", "gap"),
          R("Fable answers two scheduled jobs that ask for sonnet, so Fable runs are not zero.", "يجيب Fable عن مهمتين مجدولتين تطلبان sonnet، فلا تبلغ تشغيلات Fable الصفر.", "kun#260", "gap"),
        ],
      },
    ],
  },
]
