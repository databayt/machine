// docs/stations/support-detail-close — the dialogs of stations 7 and 8 of the Support line: knowledge and ledger (see support-chart.ts).
import { d, type StepDetail } from "./support-detail-d.ts"

export const KNOWLEDGE_DETAIL: Record<string, StepDetail> = {
  "A case is solved": d(
    ["A solved case is the cheapest source of a good answer: it was true for a real person a minute ago.", "الحالة المحلولة أرخص مصدر لجواب جيد: كان صحيحاً لشخص حقيقي قبل دقيقة."],
    ["A case closed without a reason gives nothing to record. The closer is asked for one line.", "الحالة المغلقة بلا سبب لا تعطي ما يُسجَّل. ويُطلب من المغلِق سطر واحد."],
    { code: ["support/view.ts canClose"] },
  ),
  "An entry is written": d(
    ["The question as people ask it finds the entry later. The answer in both languages serves both kinds of school.", "السؤال كما يسأله الناس يجد المدخل لاحقاً. والجواب باللغتين يخدم نوعي المدارس."],
    ["An entry that promises a date or a result the product does not give is rejected by its own rules.", "المدخل الذي يعد بموعد أو نتيجة لا يقدمها المنتج ترفضه قواعده."],
    { code: ["support/validation.rs kb_input_path"] },
  ),
  "Does it pass the scrub?": d(
    ["The knowledge base is read by a chatbot that talks to the public. One name in it would be said aloud.", "قاعدة المعرفة يقرؤها مساعد يخاطب الناس. وأي اسم فيها سيُقال بصوت عال."],
    ["A blocked entry is held with the reason, and a person rewrites it. The scrub never edits it for them.", "المدخل المحجوب يُحجز مع السبب، ويعيد شخص كتابته. ولا تعدّله التنقية عنه."],
    { issues: ["kun#277"] },
    ["It checks the entry for names, numbers, school names and message text.", "تفحص المدخل بحثاً عن أسماء وأرقام وأسماء مدارس ونص رسائل."],
  ),
  "It is blocked, not trimmed": d(
    ["Trimming could leave half a name. Blocking is the only way to be sure nothing private is published.", "القصّ قد يترك نصف اسم. والحجب هو الطريق الوحيد للتأكد من أن شيئاً خاصاً لا يُنشر."],
    ["The case keeps its solved state, and the entry waits for a rewrite. Nothing is lost.", "تبقى الحالة محلولة، ويبقى المدخل ينتظر إعادة الكتابة. ولا يضيع شيء."],
    { code: ["support/kb.tsx Knowledge"] },
  ),
  "It goes live by itself": d(
    ["A scrubbed entry is safe, and waiting for a tap would leave the next person without the answer.", "المدخل المنقّى آمن، والانتظار لضغطة يترك الشخص التالي بلا الجواب."],
    ["A wrong entry is caught by a down mark and retired. It stays in the list as retired.", "المدخل الخاطئ يلتقطه تقييم سلبي ويُسحب. ويبقى في القائمة مسحوباً."],
    { code: ["support/kb.tsx Knowledge"] },
  ),
  "An entry can be retired": d(
    ["Products change. An answer that was right last month can mislead today.", "المنتجات تتغير. والجواب الصحيح الشهر الماضي قد يضلل اليوم."],
    ["A retired entry no longer counts as a fit in triage, so a case goes to a model or a person instead.", "المدخل المسحوب لا يُعدّ مطابقة في الفرز، فتذهب الحالة إلى نموذج أو شخص."],
    { code: ["support/view.ts canRetire"] },
  ),
  "Every fix is also written as a guide": d(
    ["A guide reaches people who never ask. The same fix, written once, saves the next ten questions.", "الدليل يصل إلى من لا يسأل. والإصلاح نفسه المكتوب مرة يوفّر عشرة أسئلة تالية."],
    ["A guide that is not written leaves a gap. It shows in the Gaps tab and is closed from there.", "الدليل غير المكتوب يترك فجوة. تظهر في تبويب الفجوات وتُسدّ من هناك."],
    { code: ["support/actions.rs support_guides"], issues: ["kun#341"] },
  ),
  "The Guides tab lists them": d(
    ["Seeing the slugs in one place shows what is covered and what a case can point to.", "رؤية المعرّفات في مكان واحد تُظهر ما هو مغطى وما تستطيع الحالة الإشارة إليه."],
    ["It is a read-only list. A missing guide shows as a gap, not as an error.", "قائمة للقراءة فقط. والدليل الناقص يظهر فجوة لا خطأ."],
    { code: ["support/actions.rs support_guides"] },
  ),
  "A missing clip is briefed": d(
    ["Some answers are best shown. A six-line brief hands the video department everything it needs and nothing private.", "بعض الأجوبة يُفضَّل عرضها. ووصف من ستة أسطر يعطي قسم الفيديو كل ما يحتاجه دون شيء خاص."],
    ["The brief only asks. No clip is recorded or published by this step, and media-qa checks the finished one.", "الوصف يطلب فقط. ولا يُسجَّل مقطع ولا يُنشر في هذه الخطوة، ويفحص media-qa المقطع النهائي."],
    { issues: ["kun#341"] },
  ),
  "A question with no answer is a gap": d(
    ["Counting what we could not answer tells us what to write next, in order of how often it came back.", "عدّ ما لم نستطع الإجابة عنه يقول ما نكتبه بعد ذلك، بترتيب عودته."],
    ["A gap is a search that found no live entry, or only a draft or a stale one. Names never appear in it.", "الفجوة بحث لم يجد مدخلاً حياً، أو وجد مسودة أو قديماً فقط. ولا تظهر فيها أسماء."],
    { code: ["support/gaps.tsx GapsView"] },
  ),
  "Each gap leaves by a door": d(
    ["A gap is not a goal. Each one ends as an answer, a guide or a clip.", "الفجوة ليست هدفاً. تنتهي كل واحدة جواباً أو دليلاً أو مقطعاً."],
    ["A gap nobody closes shows again next time, higher in the list.", "الفجوة التي لا يسدّها أحد تظهر ثانية مرتفعة في القائمة."],
    { issues: ["kun#341"] },
  ),
}

export const LEDGER_DETAIL: Record<string, StepDetail> = {
  "Every send gets a line": d(
    ["Work that is not written down did not happen. A line per send is how we know who answered, and how fast.", "العمل غير المدوَّن لم يحدث. وسطر لكل إرسال هو ما يعرّفنا من أجاب وبأي سرعة."],
    ["If the ledger cannot be written, the send still stands and the line is retried.", "إن تعذّرت كتابة السجل بقي الإرسال والسطر يُعاد."],
    { code: ["support/send_parse.rs parse_meta"] },
  ),
  "A case is closed by someone": d(
    ["Who closed a case decides what it proves: the school alone, Ali, Ali with the agent, or Abdout.", "من أغلق الحالة يحدد ما تثبته: المدرسة وحدها أو علي أو علي مع الوكيل أو عبدالله."],
    ["A close with a wrong closer or case id is refused, and the case stays open.", "الإغلاق بمغلِق أو معرّف خاطئ يُرفض وتبقى الحالة مفتوحة."],
    { code: ["support/validation.rs close_args"] },
  ),
  "A person marks it up or down": d(
    ["A mark is the cheapest honest signal of a reply's quality.", "التقييم أرخص إشارة صادقة لجودة الرد."],
    ["Only up or down is accepted. Any other mark is refused.", "يُقبل «أعلى» أو «أسفل» فقط. وأي تقييم آخر يُرفض."],
    { code: ["support/validation.rs mark_args"] },
  ),
  "The scorecard": d(
    ["The move to autopilot must rest on numbers: how many cases closed, how good, how fast, and whether anything leaked.", "الانتقال إلى الطيار الآلي يجب أن يقوم على أرقام: كم أُغلق وبأي جودة وبأي سرعة وهل تسرّب شيء."],
    ["With too few cases the scorecard says there is not enough to judge. It never shows a flattering guess.", "مع حالات قليلة تقول البطاقة إن الأمر لا يكفي للحكم. ولا تعرض تخميناً مجاملاً."],
    { code: ["support/actions.rs support_scorecard"] },
  ),
  "The gate to autopilot": d(
    ["Four conditions, all needed: closed share at least 70%, quality at least 90%, zero privacy incidents, median first reply under 15 minutes.", "أربعة شروط كلها لازمة: نسبة إغلاق 70% على الأقل وجودة 90% وبلا حوادث خصوصية ووسيط أول رد أقل من 15 دقيقة."],
    ["A single failed condition keeps people in the loop. Only Abdout turns the switch.", "شرط واحد فاشل يُبقي الناس في الحلقة. ولا يحرّك المفتاح إلا عبدالله."],
    { code: ["support/trial.tsx Trial"], issues: ["kun#277"] },
  ),
  "The bench scores each stage": d(
    ["Each stage can run on a script, a free model, an open model or Claude. The bench says which earns the stage.", "كل مرحلة تعمل بنص أو نموذج مجاني أو مفتوح أو Claude. ويقول المقياس أيها يستحق المرحلة."],
    ["A stage with no score stays on its default lane. A person can pin another from the Lanes tab.", "المرحلة بلا درجة تبقى على مسارها الافتراضي. ويستطيع شخص تثبيت آخر من تبويب المسارات."],
    { code: ["support/view.ts stageRow"], page: "support-line-subs" },
  ),
}
