// docs/stations/support-detail-back — the dialogs of stations 4 to 6 of the Support line: diagnose, draft, send gate (see support-chart.ts).
import { d, type StepDetail } from "./support-detail-d.ts"

export const DIAGNOSE_DETAIL: Record<string, StepDetail> = {
  "A change case reaches diagnose": d(
    ["Only cases that need a cause come here. A guide case never pays for a diagnosis.", "لا تأتي إلى هنا إلا الحالات التي تحتاج سبباً. وحالة الدليل لا تدفع ثمن تشخيص."],
    ["A case without a work order waits at the previous stage. Nothing is diagnosed from a bare question.", "الحالة بلا أمر عمل تنتظر في المرحلة السابقة. ولا يُشخَّص شيء من سؤال مجرد."],
    { code: ["support/view.ts STAGES"] },
  ),
  "A playbook is chosen": d(
    ["Most causes repeat. A playbook turns a known cause into a probe and a fix that were already tested.", "معظم الأسباب تتكرر. ودليل العمل يحوّل سبباً معروفاً إلى فحص وإصلاح اختُبرا من قبل."],
    ["If the probe does not confirm the pick, the playbook is dropped and a person looks at the case.", "إن لم يؤكد الفحص الاختيار أُسقط دليل العمل ونظر شخص في الحالة."],
    { issues: ["kun#341", "kun#284"] },
  ),
  "The probe reads production": d(
    ["Seeing the real data is the only way to know the cause. A read-only role makes it safe to look.", "رؤية البيانات الحقيقية هي الطريق الوحيد لمعرفة السبب. والدور للقراءة فقط يجعل النظر آمناً."],
    ["A probe that cannot connect says so and writes nothing. Heavy reads wait until after the school day.", "الفحص الذي لا يتصل يقول ذلك ولا يكتب شيئاً. وتنتظر القراءات الثقيلة حتى ينتهي اليوم الدراسي."],
    { issues: ["kun#277", "kun#284"] },
  ),
  "Does the cause need a write?": d(
    ["A write changes a school's real data. It needs a gate that a read does not.", "الكتابة تغيّر بيانات مدرسة حقيقية. فتحتاج بوابة لا تحتاجها القراءة."],
    ["When unsure the answer is yes, and the case goes to the gate rather than to a write.", "عند الشك يكون الجواب نعم، وتذهب الحالة إلى البوابة لا إلى الكتابة."],
    { code: ["support/send_config.rs FIX_VERBS"] },
    ["It decides whether the fix only needs an explanation, or changes data.", "تقرر هل يحتاج الإصلاح شرحاً فقط أم يغيّر بيانات."],
  ),
  "The answer goes to the draft": d(
    ["A cause that needs no write is just an explanation. Writing it up is the next station's job.", "السبب الذي لا يحتاج كتابة مجرد شرح. وصياغته عمل المحطة التالية."],
    ["Nothing can fail here. The case moves on with its cause.", "لا شيء يفشل هنا. تمضي الحالة بسببها."],
    { page: "support-line-draft" },
  ),
  "A fix is proposed": d(
    ["Only four verbs exist: place a student, move classes, set a role and first login. A short list is a list you can check.", "توجد أربعة أفعال فقط: إلحاق طالب ونقل حصص وتعيين دور وأول دخول. والقائمة القصيرة قائمة يمكن فحصها."],
    ["A request that fits none of the four becomes a question for a person. The loop never improvises a write.", "الطلب الذي لا يناسب أياً من الأربعة يصير سؤالاً لشخص. ولا ترتجل الحلقة كتابة."],
    { code: ["support/send.rs proposal_of"], issues: ["kun#277"] },
  ),
  "A dry run shows the counts": d(
    ["Seeing how many rows will change catches a wrong school or a wrong teacher before it costs anything.", "رؤية عدد الصفوف التي ستتغير تلتقط مدرسة خاطئة أو معلماً خاطئاً قبل أن يكلّف شيئاً."],
    ["A dry run that fails or returns unexpected counts blocks the apply, and the reason shows in plain words.", "التشغيل التجريبي الفاشل أو بأعداد غير متوقعة يمنع التنفيذ، ويظهر السبب بكلمات واضحة."],
    { code: ["support/view-words.ts fixCountsLine"] },
  ),
  "You read the proposal in the app": d(
    ["The person who says yes must see what they say yes to. The hash ties the yes to exactly that proposal.", "من يقول نعم يجب أن يرى ما يقول نعم له. والرمز يربط الموافقة بهذا الاقتراح بعينه."],
    ["If the proposal changes after you read it, the hash no longer matches and the apply is refused.", "إن تغيّر الاقتراح بعد أن قرأته لم يعد الرمز مطابقاً ورُفض التنفيذ."],
    { code: ["support/send.rs fix_view"] },
  ),
  "Do you say apply?": d(
    ["Production data is the school's, not ours. A person must choose to touch it.", "بيانات الإنتاج للمدرسة لا لنا. ويجب أن يختار شخص أن يمسّها."],
    ["No answer is a no. A proposal that is never applied stays visible until someone cancels it.", "عدم الجواب لا. والاقتراح الذي لا يُنفَّذ يبقى ظاهراً حتى يلغيه أحد."],
    { code: ["support/verdict.rs apply_gate"] },
    ["It asks you to apply the proposal or leave it.", "تسألك أتنفّذ الاقتراح أم تتركه."],
  ),
  "Nothing changes": d(
    ["Leaving a fix alone is always allowed and costs nothing.", "ترك إصلاح جانباً مسموح دائماً ولا يكلّف شيئاً."],
    ["Nothing can fail here.", "لا شيء يفشل هنا."],
    { code: ["support/send.rs cancel"] },
  ),
  "A backup, then the write": d(
    ["A write can be wrong. A backup taken first lets you put the rows back.", "قد تكون الكتابة خاطئة. والنسخة الاحتياطية السابقة تتيح إعادة الصفوف."],
    ["If the backup fails, nothing is written. If the counts differ from the dry run, the write stops.", "إن فشلت النسخة لا يُكتب شيء. وإن اختلفت الأعداد عن التشغيل التجريبي توقفت الكتابة."],
    { code: ["support/send_check.rs valid_fix_hash"] },
  ),
  "Apply waits for a quiet hour": d(
    ["A write to the school's data during a lesson can break a class that is running. The window is after 21:00 school time or the weekend.", "الكتابة على بيانات المدرسة أثناء الدرس قد تعطّل حصة جارية. والنافذة بعد التاسعة مساءً بتوقيت المدرسة أو في العطلة."],
    ["Without the hash, outside the window or with a class live, the gate stays shut and says why: refused, window or live. The proposal waits.", "دون الرمز، أو خارج النافذة، أو مع حصة مباشرة، تبقى البوابة مغلقة وتقول السبب: مرفوض أو النافذة أو مباشر. ويبقى الاقتراح منتظراً."],
    { issues: ["kun#277"] },
  ),
}

export const DRAFT_DETAIL: Record<string, StepDetail> = {
  "A case needs an answer": d(
    ["Every road to the draft ends here, so the same rules of tone and privacy apply to all.", "كل طرق المسودة تنتهي هنا، فتسري قواعد النبرة والخصوصية نفسها على الجميع."],
    ["A case with no cause and no entry cannot be drafted. It waits for a person.", "الحالة بلا سبب ولا مدخل لا تُصاغ. وتنتظر شخصاً."],
    { code: ["support/view.ts STAGES"] },
  ),
  "Is there a live knowledge entry?": d(
    ["A reply built on a written, scrubbed entry is one a person already checked.", "الرد المبني على مدخل مكتوب ومنقّى سبق أن راجعه شخص."],
    ["No entry means no draft. Guessing a school's answer would be worse than saying a person will look.", "لا مدخل يعني لا مسودة. وتخمين جواب مدرسة أسوأ من القول إن شخصاً سينظر."],
    { page: "support-line-knowledge" },
    ["It checks that a live entry or a diagnosis backs the answer.", "تتحقق أن مدخلاً حياً أو تشخيصاً يسند الجواب."],
  ),
  "It is marked as needing a person": d(
    ["It is honest: the line does not know. The case becomes your question instead of a bad reply.", "هذا صادق: الخط لا يعرف. وتصير الحالة سؤالك بدل رد سيئ."],
    ["Nothing fails. The case shows in Waiting, and what you write there can become a new entry.", "لا شيء يفشل. تظهر الحالة في الانتظار، وما تكتبه هناك يمكن أن يصير مدخلاً جديداً."],
    { code: ["support/cases.tsx Waiting"] },
  ),
  "An open model drafts the reply": d(
    ["Drafting is routine work. A free or open-weight model does it for nothing, on text that has no names in it.", "الصياغة عمل روتيني. ويؤديها نموذج مجاني أو مفتوح بلا كلفة، على نص لا أسماء فيه."],
    ["If a model errors, times out, is rate limited or answers nothing, the next model of the list is tried.", "إن أخطأ النموذج أو انتهت مهلته أو قُيّد أو لم يجب جُرّب التالي في القائمة."],
    { issues: ["kun#341"] },
  ),
  "The words are masked first": d(
    ["An open model is somebody else's server. Only words from a fixed list and the help guides may leave this Mac.", "النموذج المفتوح خادم غيرنا. ولا يخرج من هذا الحاسوب إلا كلمات من قائمة ثابتة وأدلة المساعدة."],
    ["A leak found anywhere switches the open lane off at once, and drafts fall back to a person.", "أي تسرّب يوقف المسار المفتوح فوراً، وتعود المسودات إلى شخص."],
    { issues: ["kun#341"] },
  ),
  "The draft waits at the send gate": d(
    ["Nothing reaches a person without a yes. The draft is only a proposal.", "لا يصل شيء إلى شخص بلا موافقة. والمسودة مجرد اقتراح."],
    ["If the draft file is missing, the gate says so and the case goes back to draft.", "إن غاب ملف المسودة قالت البوابة ذلك وعادت الحالة إلى الصياغة."],
    { code: ["support/draft-gate.tsx DraftGate"] },
  ),
  "You can edit it": d(
    ["The agent drafts fast, you know the school. A quick edit is cheaper than a long prompt.", "الوكيل يصوغ بسرعة وأنت تعرف المدرسة. وتعديل سريع أرخص من توجيه طويل."],
    ["An edit changes the text, so an earlier approval no longer applies. You approve the new text.", "التعديل يغيّر النص، فلا تسري موافقة سابقة. وتعتمد النص الجديد."],
    { code: ["support/actions.rs support_draft"] },
  ),
  "Does the case come from WhatsApp?": d(
    ["Only WhatsApp has a chat to paste into. A report or a chatbot reply goes back through the app that asked.", "واتساب وحده فيه محادثة يُلصق فيها. ورد البلاغ أو المساعد يعود عبر التطبيق الذي سأل."],
    ["If the case has no draft file or is not at the send stage, it cannot be sent from here.", "إن لم يكن للحالة ملف مسودة أو لم تبلغ مرحلة الإرسال لم يمكن إرسالها من هنا."],
    { code: ["support/view.ts isInAppDoor"] },
    ["It tells a WhatsApp case, which can be sent from this Mac, from an in-app one.", "تفرّق حالة واتساب، التي تُرسل من هذا الحاسوب، عن حالة داخل التطبيق."],
  ),
  "It is not sent from this Mac": d(
    ["The Mac sends only into WhatsApp. A person who asked in the app or the chatbot is answered through that door.", "لا يرسل الحاسوب إلا في واتساب. ومن سأل في التطبيق أو المساعد يُجاب عبر بابه."],
    ["The draft stays with the case, and no WhatsApp message is made for it.", "تبقى المسودة مع الحالة، ولا تُصنع لها رسالة واتساب."],
    { code: ["support/view.ts canSendHere"] },
  ),
  "It goes to the send gate": d(
    ["WhatsApp replies are the one thing the Mac sends, so they pass the strictest gate.", "ردود واتساب هي الشيء الوحيد الذي يرسله الحاسوب، فتمر بأشد بوابة."],
    ["See the send gate station for what can refuse it.", "راجع محطة بوابة الإرسال لتعرف ما قد يرفضه."],
    { code: ["support/view.ts canSendHere"], page: "support-line-send" },
  ),
}

export const SEND_DETAIL: Record<string, StepDetail> = {
  "A draft is ready to send": d(
    ["Sending is the only step that cannot be undone, so it has its own station and its own rules.", "الإرسال الخطوة الوحيدة التي لا رجعة فيها، فله محطته وقواعده."],
    ["A draft that is not at the send stage, or has no file, cannot be previewed.", "المسودة التي ليست في مرحلة الإرسال أو بلا ملف لا تُعاين."],
    { code: ["support/view.ts sendPhase"] },
  ),
  "Preview runs the checks": d(
    ["Checking first means a refusal costs nothing. The send is attempted only when every check passes.", "الفحص أولاً يجعل الرفض بلا كلفة. ولا يُحاوَل الإرسال إلا إن نجحت كل الفحوص."],
    ["A check that times out is a refusal with its reason. The draft is never sent on a maybe.", "الفحص الذي تنتهي مهلته رفض مع سببه. ولا تُرسل المسودة على احتمال."],
    { code: ["support/send_config.rs CHECK_REASONS"] },
  ),
  "Did the checks pass?": d(
    ["The target must be exactly the reply group, with nobody at the Mac and an empty composer.", "يجب أن يكون الهدف مجموعة الردود بالضبط، ولا أحد عند الحاسوب، ومربع الكتابة فارغاً."],
    ["A refusal carries its reason in words, and you can try again when it clears.", "يحمل الرفض سببه بالكلمات، وتجرب ثانية حين يزول."],
    { code: ["support/send_parse.rs parse_preview"] },
    ["It decides whether the Mac may paste into the reply group right now.", "تقرر هل يجوز للحاسوب أن يلصق في مجموعة الردود الآن."],
  ),
  "The send waits": d(
    ["Waiting is safer than sending into a chat where a person is typing.", "الانتظار أسلم من الإرسال في محادثة يكتب فيها شخص."],
    ["The draft stays at the gate. Nothing is lost and nothing is sent.", "تبقى المسودة عند البوابة. فلا يضيع شيء ولا يُرسل شيء."],
    { code: ["support/view-words.ts sendReasonText"] },
  ),
  "You tap Send": d(
    ["The yes is yours. The hash makes it a yes to this exact text, so an edit cannot slip in behind it.", "الموافقة لك. والرمز يجعلها موافقة على هذا النص بعينه، فلا يتسلل تعديل خلفها."],
    ["If the text changed since the preview, the hash is refused and you preview again.", "إن تغيّر النص منذ المعاينة رُفض الرمز وعاينت ثانية."],
    { code: ["support/send_check.rs valid_send_hash"] },
  ),
  "An approval lasts two hours": d(
    ["A yes given in the morning should not send an afternoon the school has since changed.", "موافقة الصباح لا يجب أن تُرسل بعد ظهر تغيّر فيه حال المدرسة."],
    ["After two hours the approval lapses and the draft returns to the gate for a new yes.", "بعد ساعتين تسقط الموافقة وتعود المسودة إلى البوابة لتنال نعم جديدة."],
    { code: ["support/view.ts sendPhase"] },
  ),
  "It waits until the Mac is idle": d(
    ["A paste while you type would put words in your message. Waiting 120 seconds of quiet avoids that.", "اللصق وأنت تكتب يضع كلمات في رسالتك. وانتظار 120 ثانية من الهدوء يتجنب ذلك."],
    ["If you are never idle, the send keeps waiting and is shown as waiting. It never forces its way in.", "إن لم تخلُ أبداً بقي الإرسال ينتظر ويظهر منتظراً. ولا يقتحم."],
    { code: ["support/send_parse.rs parse_outgoing"] },
  ),
  "It checks the header and the composer": d(
    ["A message pasted into the wrong chat cannot be taken back. The header proves the chat, an empty composer proves nothing is mixed in.", "رسالة تُلصق في محادثة خاطئة لا تُسترد. والعنوان يثبت المحادثة، والمربع الفارغ يثبت أنه لا شيء يختلط."],
    ["A wrong header or a non-empty composer stops the send with a reason. Nothing is pasted.", "العنوان الخاطئ أو المربع غير الفارغ يوقف الإرسال بسبب. ولا يُلصق شيء."],
    { issues: ["kun#277"] },
  ),
  "It pastes and presses Enter": d(
    ["The app sends the way a person would, so no private WhatsApp interface is used.", "يرسل التطبيق كما يفعل الشخص، فلا تُستعمل واجهة واتساب خاصة."],
    ["If WhatsApp Desktop is closed or locked, the paste fails and the send is marked as not done.", "إن كان WhatsApp Desktop مغلقاً أو مقفلاً فشل اللصق وعُلّم الإرسال غير منجز."],
    { code: ["support/send.rs run_outgoing"] },
  ),
  "Does the sent row appear?": d(
    ["The chat file is the proof. A send is counted only when its row shows as ours.", "ملف المحادثات هو الدليل. ولا يُعدّ الإرسال إلا حين يظهر صفه منا."],
    ["If the row cannot be found, the result is unknown, never a guess.", "إن لم يوجد الصف كانت النتيجة مجهولة لا تخميناً."],
    { code: ["support/send_types.rs Outgoing"] },
    ["It looks in the chat file for the row of the message we just sent.", "تبحث في ملف المحادثات عن صف الرسالة التي أرسلناها للتو."],
  ),
  "The send is recorded": d(
    ["A recorded send lets the ledger count replies and the next draft know what was said.", "الإرسال المسجَّل يتيح للسجل عدّ الردود وللمسودة التالية معرفة ما قيل."],
    ["If the ledger write fails, the send still stands and the line is written on the next run.", "إن فشلت كتابة السجل بقي الإرسال قائماً وكُتب السطر في التشغيل التالي."],
    { page: "support-line-ledger" },
  ),
  "It is marked unknown": d(
    ["Sending twice a message nobody was sure about is worse than asking you to look once.", "إرسال رسالة مرتين لم يتأكد منها أحد أسوأ من أن نطلب منك النظر مرة."],
    ["It stays unknown until you look at the chat and clear it, so it is never retried by itself.", "تبقى مجهولة حتى تنظر في المحادثة وتزيلها، فلا تُعاد وحدها."],
    { code: ["support/send.rs clear_unknown"] },
  ),
  "Only the reply group": d(
    ["One known group means a wrong send has nowhere to go. No direct message, to anyone.", "مجموعة واحدة معروفة تعني أن الإرسال الخاطئ لا وجهة له. ولا رسالة خاصة لأحد."],
    ["A config that names another chat is refused by the check. The reply chat is a setting of the school.", "الإعداد الذي يسمّي محادثة أخرى يرفضه الفحص. ومحادثة الردود إعداد للمدرسة."],
    { issues: ["kun#277"] },
  ),
  "The parents' group is read-only": d(
    ["Parents did not agree to a bot in their group. Kun reads it to find cases and stays silent there.", "لم يوافق أولياء الأمور على روبوت في مجموعتهم. يقرؤها كُن ليجد الحالات ويصمت فيها."],
    ["Nothing in the code path can send there. A reply to a parent goes to the reply group for a person to relay.", "لا مسار في الشيفرة يرسل هناك. ورد ولي الأمر يذهب إلى مجموعة الردود ليوصله شخص."],
    { issues: ["kun#277"] },
  ),
  "Auto-answer is off": d(
    ["Answering without a person is the last step to autopilot. It is built but switched off until the bench passes and Abdout turns it on.", "الرد دون شخص آخر خطوة نحو الطيار الآلي. وهو مبني لكنه متوقف حتى ينجح المقياس ويشغّله عبدالله."],
    ["It may send only a guide case with a live entry, a score above the minimum, outside quiet hours, to the reply group. Any failed condition holds it for a yes. It is logged as auto.", "لا يرسل إلا حالة دليل بمدخل حي ودرجة فوق الحد خارج ساعات الهدوء إلى مجموعة الردود. وأي شرط فاشل يحجزها لموافقة. ويُسجَّل أنه آلي."],
    { issues: ["kun#341"] },
  ),
}
