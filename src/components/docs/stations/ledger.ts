// docs/ledger — a station of the order chain.
import type { Page } from "../config.ts"
import { B, S, T } from "./helpers.ts"

export const LEDGER: Page[] = [
  {
    id: "order-ledger",
    parent: "order",
    title: T("Ledger", "السجل"),
    lead: T(
      "The ledger closes the loop: accept closes an issue only when its evidence holds, score mints points for the person who did it, and learn teaches the gate new words and misroutes. Learning feeds back to the gate, which is the dashed arrow on the chain.",
      "يغلق السجل الحلقة: القبول لا يغلق قضية إلا حين يثبت دليلها، والاحتساب يمنح نقاطاً لمن أنجزها، والتعلّم يعلّم البوابة كلمات جديدة وتوجيهاً خاطئاً. ويعود التعلّم إلى البوابة، وهو السهم المتقطع في السلسلة.",
    ),
    blocks: [
      {
        head: T("The prompt ledger", "سجل الطلبات"),
        items: [
          T("On every send in the app, gate/ledger.rs writes each gate pass and its finish to ~/.kun/machine/prompts.jsonl.", "عند كل إرسال في التطبيق يكتب gate/ledger.rs كل مرور في البوابة ونهايته إلى ~/.kun/machine/prompts.jsonl."),
          T("While the app runs, gate/sync.rs and redact.rs send the unsynced lines to kun's MachinePrompt table every minute, with credentials redacted.", "وما دام التطبيق يعمل يرسل gate/sync.rs وredact.rs الأسطر غير المتزامنة إلى جدول MachinePrompt في كن كل دقيقة، مع حجب بيانات الاعتماد."),
        ],
      },
      {
        head: T("In and out", "المدخل والمخرج"),
        items: [
          T("In: closed and in-review issues with their evidence, and the prompt lines of the gate.", "المدخل: القضايا المغلقة وقيد المراجعة مع أدلتها، وأسطر الطلبات من البوابة."),
          T("Out: verdicts, proof lines with points, and a vocabulary file the gate reads.", "المخرج: أحكام وأسطر إثبات بنقاط وملف مفردات تقرؤه البوابة."),
        ],
      },
      {
        head: T("Status and open items", "الحال والمفتوح"),
        items: [
          T("Fixed: learning ran only by hand (kun 21e63ed, kun#253). It now runs every maintain tick, with misroutes behind the DECIDE gate.", "أُصلح: كان التعلّم يعمل يدوياً فقط (kun 21e63ed وkun#253). يعمل الآن في كل نبضة صيانة مع التوجيه الخاطئ خلف بوابة DECIDE."),
          T("Fixed: one broken cron job made the chain read 60% failing. Chain runs and jobs are now scored apart.", "أُصلح: كانت مهمة cron معطلة واحدة تجعل السلسلة تبدو فاشلة بنسبة 60%. تُحتسب الآن تشغيلات السلسلة والمهام منفصلة."),
          T("Fixed: the scorecard could not see the terminal, Hermes or the issue door (kun#269).", "أُصلح: لم تكن لوحة النتائج ترى الطرفية ولا Hermes ولا باب القضية (kun#269)."),
          T("Filed: seek:ats fails every run (kun#273; the next run will say why), and Fable answers two scheduled jobs that ask for sonnet (kun#260).", "مرفوع: seek:ats تفشل في كل تشغيل (kun#273؛ وسيقول التشغيل التالي السبب)، وFable يجيب عن مهمتين مجدولتين تطلبان sonnet (kun#260)."),
          T("Open: the accept loop is not scheduled, so steps and issues wait in review until someone runs it. Accept closes issues and writes proof lines, so scheduling it (in the maintain tick, owner Mac only) needs the owner's yes. Proposed on kun#253.", "مفتوح: حلقة القبول غير مجدولة، فتنتظر الخطوات والقضايا في المراجعة حتى يشغّلها أحد. ويغلق القبول قضايا ويكتب أسطر إثبات، فجدولته (في نبضة الصيانة، على حاسوب المالك فقط) تحتاج موافقة المالك. مقترح في kun#253."),
        ],
      },
    ],
  },
  {
    id: "order-ledger-accept",
    parent: "order-ledger",
    title: T("Accept and score", "القبول والاحتساب"),
    lead: T(
      "accept.mjs closes an issue only when its evidence holds. ledger.mjs then mints points for the person who did the work, and runs with accept.",
      "لا يغلق accept.mjs قضية إلا حين يثبت دليلها. ثم يمنح ledger.mjs نقاطاً لمن أنجز العمل، ويعمل مع القبول.",
    ),
    blocks: [
      {
        head: T("What accept judges", "على ماذا يحكم القبول"),
        lines: [
          T("accept.mjs judges every open status:review issue across databayt. It also judges issues closed as completed by a Closes commit since accept.score_from (2026-12-06) that carry no verdict, and it reopens those first.", "يحكم accept.mjs على كل قضية مفتوحة بوسم status:review في databayt. ويحكم أيضاً على القضايا التي أغلقها إيداع Closes كمكتملة منذ accept.score_from (2026-12-06) ولا حكم عليها، وتُعاد فتحها أولاً."),
          T("You run it by hand or from a session. It is not scheduled.", "تشغّله يدوياً أو من جلسة. وليس مجدولاً."),
        ],
      },
      {
        head: T("Pass or hold", "نجاح أو حجز"),
        flow: [
          S("start", "An issue is in review.", "قضية قيد المراجعة."),
          S("ask", "Does a challenge label sit on it?", "هل عليها وسم challenge؟", undefined, undefined, [
            B("Yes", "نعم", [S("end", "The issue waits.", "تنتظر القضية.")]),
            B("No", "لا", [
              S("step", "Check a: the Acceptance checklist has an item, and every item is ticked.", "افحص أ: لقائمة القبول بند، وكل البنود مؤشَّرة."),
              S("step", "Check b: a commit on the default branch references the issue, or a run receipt carries artifacts, or a closed machine child names it as its parent.", "افحص ب: إيداع في الفرع الافتراضي يشير إلى القضية، أو إيصال تشغيل يحمل مخرجات، أو ابن آلي مغلق يسمّيها أباً."),
              S("step", "Check c: when a commit exists, the latest referencing commit's statuses and check runs are green.", "افحص ج: حين يوجد إيداع، تكون حالات آخر إيداع يشير إليها وفحوصه خضراء."),
              S("ask", "Does everything hold?", "هل يثبت كل شيء؟", undefined, undefined, [
                B("Yes", "نعم", [S("end", "PASS: a verdict comment, the accepted label, and a close as completed.", "PASS: تعليق حكم ووسم accepted وإغلاق كمكتملة.")]),
                B("No", "لا", [S("fail", "HOLD: the verdict names the missing piece.", "HOLD: يسمّي الحكم ما ينقص.")]),
              ]),
            ]),
          ]),
        ],
      },
      {
        head: T("Machine issues", "القضايا الآلية"),
        lines: [
          T("Issues with a machine label are never judged themselves. They credit their parent, and they never score.", "القضايا ذات الوسم الآلي لا يُحكم عليها هي نفسها. بل تنسب الفضل لأبيها، ولا تُحتسب نقاطها أبداً."),
        ],
      },
      {
        head: T("Score", "الاحتساب"),
        items: [
          T("ledger.mjs reads closed issues with rate:, for: and holder: labels.", "يقرأ ledger.mjs القضايا المغلقة ذات الأوسمة rate: وfor: وholder:."),
          T("An accepted issue mints its rate (1, 2, 3, 5 or 8; the type sets the default) for the person in its for: label.", "تمنح القضية المقبولة قيمتها (1 أو 2 أو 3 أو 5 أو 8؛ ويحدد النوع القيمة الافتراضية) للشخص في وسم for:."),
          T("Points mint after the 48-hour challenge window, or at once when the department lead labels it accepted-by.", "وتُمنح النقاط بعد نافذة التحدي البالغة 48 ساعة، أو فوراً حين يسمها قائد القسم بـ accepted-by."),
          T("ledger.mjs proof --write appends a hash-chained line to ledger/<year>.jsonl, with a Merkle root.", "ويضيف ledger.mjs proof --write سطراً متسلسل التجزئة إلى ledger/<year>.jsonl مع جذر Merkle."),
        ],
      },
    ],
  },
  {
    id: "order-ledger-learn",
    parent: "order-ledger",
    title: T("Learning", "التعلّم"),
    lead: T(
      "learn-prompts.mjs reads history, the ledger and the packs and writes gate-vocab.json, which the gate reads. It runs every maintain tick, since kun 21e63ed.",
      "يقرأ learn-prompts.mjs التاريخ والسجل والحزم ويكتب gate-vocab.json الذي تقرؤه البوابة. ويعمل في كل نبضة صيانة منذ kun 21e63ed.",
    ),
    blocks: [
      {
        head: T("What it writes", "ما الذي يكتبه"),
        lines: [
          T("It costs zero tokens and makes no network call. A prompt that matches a secret pattern is dropped before anything is counted, and the finished file is scanned again before it is written.", "لا يكلّف أي رموز ولا يستدعي الشبكة. والطلب الذي يطابق نمط سرّ يُسقَط قبل أن يُحتسب شيء، ويُفحص الملف النهائي مرة أخرى قبل كتابته."),
        ],
        items: [
          T("phrases: multi-session phrases whose prompts land in one department.", "phrases: عبارات متعددة الجلسات تقع طلباتها في قسم واحد."),
          T("dictionary: typo and fix, meaning a rare token near a frequent one (length 4 or more, ratio 10 or more).", "dictionary: خطأ وتصحيحه، أي رمز نادر قرب رمز شائع (الطول 4 فأكثر، والنسبة 10 فأكثر)."),
          T("misroutes: from the app's ledger only. The same text re-sent within 10 minutes to another department.", "misroutes: من سجل التطبيق فقط. النص نفسه أُعيد إرساله خلال 10 دقائق إلى قسم آخر."),
          T("intents and hotwords: frequent redacted first lines, and the words voice should listen for.", "intents وhotwords: الأسطر الأولى المتكررة بعد الحجب، والكلمات التي يجب أن يصغي إليها الصوت."),
        ],
      },
      {
        head: T("Who reads it", "من يقرؤه"),
        items: [
          T("The app's gate (gate/vocab.rs, cached by file time) and the terminal router resolve.mjs.", "بوابة التطبيق (gate/vocab.rs، مخزَّن بحسب وقت الملف) وموجّه الطرفية resolve.mjs."),
          T("In the gate, a multi-word phrase adds its weight, a single learned word adds at most 3, and a misroute phrase takes 3 from the department it wrongly went to.", "وفي البوابة تضيف العبارة متعددة الكلمات وزنها، وتضيف الكلمة المتعلَّمة المفردة 3 كحد أقصى، وتأخذ عبارة التوجيه الخاطئ 3 من القسم الذي ذهبت إليه خطأً."),
        ],
      },
      {
        head: T("The human gate on misroutes", "بوابة الإنسان على التوجيه الخاطئ"),
        lines: [
          T("The maintain tick runs learn-prompts with --keep-misroutes. That refreshes everything but carries misroute rules over unchanged.", "تشغّل نبضة الصيانة learn-prompts مع --keep-misroutes. وهذا يحدّث كل شيء لكنه ينقل قواعد التوجيه الخاطئ دون تغيير."),
          T("The prompts detector in improve.mjs files each new phrase weight as SAFE and each new misroute rule as DECIDE. Approving a misroute rule means one run of learn-prompts without the flag. A routing rule never changes without a person.", "ويسجّل كاشف prompts في improve.mjs كل وزن عبارة جديد كـ SAFE وكل قاعدة توجيه خاطئ جديدة كـ DECIDE. والموافقة على قاعدة توجيه خاطئ تعني تشغيلاً واحداً لـ learn-prompts دون الراية. ولا تتغير قاعدة توجيه دون شخص."),
        ],
      },
    ],
  },
  {
    id: "order-ledger-scorecard",
    parent: "order-ledger",
    title: T("The scorecard", "لوحة النتائج"),
    lead: T(
      "gabriel.mjs score reads everything and writes nothing. It is read-only, costs zero tokens, and runs on request.",
      "يقرأ gabriel.mjs score كل شيء ولا يكتب شيئاً. وهو للقراءة فقط وبلا رموز، ويعمل عند الطلب.",
    ),
    blocks: [
      {
        head: T("Four sections", "أربعة أقسام"),
        lines: [T("Run it with --days N or --json.", "شغّله مع --days N أو --json.")],
        items: [
          T("DOORS: asks per door. Chat and voice (with a department), terminal (with a lane), Hermes and issue (finished).", "DOORS: الطلبات لكل باب. المحادثة والصوت (بقسم)، والطرفية (بمسار)، وHermes والقضية (المنتهية)."),
          T("GATE: messages, picked %, formula %, sub %, refined %, fallback %, outcome and median time, by department. Target: picked 80% or more.", "GATE: الرسائل ونسب الاختيار والصيغة والقسم الفرعي والتنقيح والرجوع، والنتيجة والوقت الوسيط، لكل قسم. الهدف: الاختيار 80% فأكثر."),
          T("RUNS: chain (a person's ask) apart from jobs (scheduled), with the worst jobs named; lanes; tokens; Fable runs. Targets: chain failure 10% or less, Fable runs 0.", "RUNS: السلسلة (طلب شخص) منفصلة عن المهام (المجدولة) مع تسمية أسوأ المهام؛ والمسارات؛ والرموز؛ وتشغيلات Fable. الهدفان: فشل السلسلة 10% فأقل، وتشغيلات Fable صفر."),
          T("STEPS: order-steps opened, closed, open, in progress and in review; needs-owner waiting and the oldest; stuck plans. Target: owner wait 48 hours or less.", "STEPS: الخطوات المفتوحة والمغلقة والمفتوحة حالياً وقيد التنفيذ وقيد المراجعة؛ وneeds-owner المنتظرة وأقدمها؛ والخطط العالقة. الهدف: انتظار المالك 48 ساعة فأقل."),
        ],
      },
      {
        head: T("Status on 2026-12-05", "الحال في 2026-12-05"),
        items: [
          T("DOORS: chat 12 (department 100%), voice 0, terminal 241 (lane 74.3%, repo 43.2%), hermes 0, issue 0.", "DOORS: محادثة 12 (قسم 100%)، وصوت 0، وطرفية 241 (مسار 74.3% ومستودع 43.2%)، وhermes 0، وقضية 0."),
          T("GATE: 12 messages, picked 100%, formula 8.3%, sub 0%, refined 91.7%.", "GATE: 12 رسالة، اختيار 100%، صيغة 8.3%، قسم فرعي 0%، تنقيح 91.7%."),
          T("RUNS: chain 1, fail 0%. Jobs 307, fail 60.3%, of which seek:ats failed 182 of 182. Fable runs 17.", "RUNS: سلسلة 1، فشل 0%. ومهام 307، فشل 60.3%، منها seek:ats فشلت 182 من 182. وتشغيلات Fable 17."),
          T("STEPS: 2 opened, 2 closed, none waiting, no stuck plan.", "STEPS: فُتحت 2 وأُغلقت 2، ولا شيء ينتظر، ولا خطة عالقة."),
          T("Learning: a first refresh with the tick's command gave 2,593 phrases, 1,680 typo fixes, 81 intents, 200 hotwords and 0 misroutes, from 15,128 terminal prompts and 12 app prompts.", "التعلّم: أول تحديث بأمر النبضة أعطى 2,593 عبارة و1,680 تصحيح أخطاء و81 نيّة و200 كلمة صوتية و0 توجيه خاطئ، من 15,128 طلب طرفية و12 طلب تطبيق."),
          T("The Fable runs are seek:tailor and jobs:facts, which ask for sonnet and are answered by Fable (kun#260).", "وتشغيلات Fable هي seek:tailor وjobs:facts، تطلبان sonnet ويجيب عنهما Fable (kun#260)."),
        ],
      },
      {
        head: T("Read-only checks", "فحوص للقراءة فقط"),
        items: [
          T("gabriel score: the scorecard.", "gabriel score: لوحة النتائج."),
          T("accept --dry-run: what accept would do now.", "accept --dry-run: ما سيفعله القبول الآن."),
          T("learn-prompts --dry-run --stats: what learning would write.", "learn-prompts --dry-run --stats: ما سيكتبه التعلّم."),
        ],
      },
    ],
  },
]
