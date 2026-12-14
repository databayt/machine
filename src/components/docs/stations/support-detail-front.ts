// docs/stations/support-detail-front — the dialogs of the first three stations of the Support line: doors, inbox, triage (see support-chart.ts).
// Keyed by the card's English text, unique within its page. Write what is true today.
import { d, type StepDetail } from "./support-detail-d.ts"


export const DOORS_DETAIL: Record<string, StepDetail> = {
  "Someone at a school needs help": d(
    ["Support starts with a person, not with a ticket. The line meets them where they already are.", "يبدأ الدعم بشخص لا بتذكرة. ويلقاه الخط حيث هو."],
    ["A person who finds no door asks a colleague, and the question never reaches us. The three doors and the help center exist to prevent that.", "من لا يجد باباً يسأل زميلاً فلا يصلنا السؤال. وُجدت الأبواب الثلاثة ومركز المساعدة لمنع ذلك."],
    { issues: ["kun#341", "kun#277"], page: "support-line" },
  ),
  "Which door do they use?": d(
    ["Every door ends in the same item, so the rest of the line does not care which one was used.", "كل باب ينتهي بالعنصر نفسه، فلا يهتم بقية الخط بأي باب استُعمل."],
    ["A door that is switched off is shown as off, not as a failure. A person can always fall back to another door.", "الباب المعطَّل يظهر متوقفاً لا فاشلاً. ويستطيع الشخص دائماً أن يلجأ إلى باب آخر."],
    { issues: ["kun#277"] },
    ["It names how the question arrived: the report dialog, the chatbot or a WhatsApp group.", "تسمّي كيف وصل السؤال: نافذة البلاغ أو المساعد أو مجموعة واتساب."],
  ),
  "The report dialog": d(
    ["Inside the app a person is already signed in, so we know their role and school without asking.", "داخل التطبيق يكون الشخص مسجلاً، فنعرف دوره ومدرسته دون سؤال."],
    ["If the item cannot be saved, the dialog says so and keeps the text. Nothing is lost silently.", "إن تعذّر حفظ العنصر قالت النافذة ذلك وأبقت النص. فلا يضيع شيء بصمت."],
    { code: ["support/view-words.ts doorLabel"], issues: ["kun#277"] },
  ),
  "The chatbot": d(
    ["Most questions have a guide. The chatbot answers them in a minute and spares everyone the wait.", "لمعظم الأسئلة دليل. يجيب عنها المساعد في دقيقة ويوفّر الانتظار على الجميع."],
    ["When it cannot settle a question it says so and hands it over as an item, and it never invents an answer.", "حين لا يحسم سؤالاً يقول ذلك ويسلّمه عنصراً، ولا يخترع جواباً."],
    { issues: ["hogwarts#600", "kun#343"], page: "support-line-mcp" },
  ),
  "A WhatsApp group": d(
    ["Schools already talk in WhatsApp. Reading their groups meets them there, with no new habit to teach.", "المدارس تتحدث أصلاً في واتساب. وقراءة مجموعاتها تلقاها هناك دون عادة جديدة."],
    ["If the read is refused or the app is closed, the cases wait and the banner says why. Nothing is guessed.", "إن رُفضت القراءة أو أُغلق التطبيق انتظرت الحالات وقال الشريط السبب. ولا يُخمَّن شيء."],
    { code: ["support/reader.rs background"], issues: ["kun#277"] },
  ),
  "The help center answers first": d(
    ["A guide is the cheapest answer: written once, read by everyone, and it never tires.", "الدليل أرخص جواب: يُكتب مرة ويقرؤه الجميع ولا يتعب."],
    ["A guide that is out of date sends people to a person. That is how a gap is found and a guide is fixed.", "الدليل القديم يرسل الناس إلى شخص. وبهذا تُكتشف الفجوة ويُصلح الدليل."],
    { page: "support-line-knowledge" },
  ),
  "Every door writes one SupportItem": d(
    ["One shape for every door means one inbox, one clock and one ledger.", "شكل واحد لكل باب يعني صندوق وارد واحداً وساعة واحدة وسجلاً واحداً."],
    ["An item that fails to save is retried by its door. Nothing is created half-way.", "العنصر الذي يفشل حفظه يعيد بابه المحاولة. ولا يُنشأ شيء ناقصاً."],
    { issues: ["kun#277"], page: "support-line-inbox" },
  ),
  "Is it a WhatsApp message?": d(
    ["WhatsApp messages never pass through a server of ours. They are read on the Mac that holds the app.", "رسائل واتساب لا تمر بأي خادم لنا. تُقرأ على الحاسوب الذي فيه التطبيق."],
    ["If the Mac is off, WhatsApp cases wait until it wakes. Report and chatbot items do not wait on it.", "إن كان الحاسوب مطفأً انتظرت حالات واتساب حتى يستيقظ. ولا تنتظره عناصر البلاغ والمساعد."],
    { code: ["support/view.ts isInAppDoor"] },
    ["It splits the in-app doors from WhatsApp, because only WhatsApp is read from the Mac.", "تفصل أبواب التطبيق عن واتساب، لأن واتساب وحده يُقرأ من الحاسوب."],
  ),
  "It waits in the inbox": d(
    ["The hogwarts API is the one place both kinds of items meet before the Mac pulls them.", "واجهة hogwarts هي المكان الذي تلتقي فيه العناصر قبل أن يسحبها الحاسوب."],
    ["If the API is down the Mac sees nothing new and the job says why. The items are still there afterwards.", "إن تعطلت الواجهة لا يرى الحاسوب جديداً وتقول المهمة السبب. وتبقى العناصر بعد ذلك."],
    { issues: ["kun#277"] },
  ),
  "Only this Mac can see it": d(
    ["Chats hold names, and parents did not agree to a server reading them. A local, read-only read keeps that promise.", "المحادثات فيها أسماء، ولم يوافق أولياء الأمور على أن يقرأها خادم. والقراءة المحلية للقراءة فقط تحفظ الوعد."],
    ["If WhatsApp Desktop is not installed or never opened, there is no file and the reader reports that.", "إن لم يكن WhatsApp Desktop مثبتاً أو لم يُفتح فلا ملف، ويذكر القارئ ذلك."],
    { code: ["support/reader.rs available_in"] },
  ),
  "May Kun read the chat file?": d(
    ["macOS guards the chat file. The read works only when you have given Kun Full Disk Access.", "يحمي macOS ملف المحادثات. وتعمل القراءة فقط إن منحت كُن الوصول الكامل للقرص."],
    ["A refusal is shown as a banner with the way to the right Settings pane. Kun never tries another way around.", "يظهر الرفض شريطاً مع الطريق إلى لوحة الإعدادات المناسبة. ولا يحاول كُن طريقاً آخر."],
    { code: ["support/reader_types.rs ReadStatus"] },
    ["It checks whether macOS lets Kun open WhatsApp Desktop's chat file.", "تفحص هل يسمح macOS لكُن بفتح ملف محادثات WhatsApp Desktop."],
  ),
  "Full Disk Access is missing": d(
    ["Without the permission a read would fail every time, so the reader stops and says so instead of looping.", "بدون الإذن تفشل كل قراءة، فيتوقف القارئ ويقول ذلك بدل أن يدور."],
    ["This is broken today: reading has been off since 12-01, so WhatsApp cases do not arrive until you grant the access.", "هذا معطّل اليوم: القراءة متوقفة منذ 12-01، فلا تصل حالات واتساب حتى تمنح الإذن."],
    { code: ["support/reader.rs set_reading_in"], issues: ["machine#137"] },
  ),
  "New messages are read": d(
    ["Only the groups named in the school's config are read, so the reader never wanders into private chats.", "تُقرأ المجموعات المذكورة في إعداد المدرسة فقط، فلا يتجول القارئ في المحادثات الخاصة."],
    ["A group that cannot be found is skipped with a note. The others are still read.", "المجموعة التي لا تُوجد تُتخطى مع ملاحظة. وتُقرأ الأخرى."],
    { code: ["support/reader_status.rs parse_health"] },
  ),
  "Voice notes become text": d(
    ["Many asks are voice notes, so a case made of sound alone would be skipped. Text can be searched and classified.", "كثير من الطلبات ملاحظات صوتية، فالحالة من صوت فقط ستُهمل. والنص يمكن البحث فيه وتصنيفه."],
    ["If ffmpeg or the model is missing, the case keeps no reading and waits. It is not classified from nothing.", "إن غاب ffmpeg أو النموذج لم تأخذ الحالة قراءة وانتظرت. ولا تُصنَّف من لا شيء."],
    { issues: ["kun#277"] },
  ),
}

export const INBOX_DETAIL: Record<string, StepDetail> = {
  "A job runs every 5 minutes": d(
    ["Five minutes is fast enough for a school day and slow enough to cost nothing.", "خمس دقائق سريعة بما يكفي ليوم دراسي وبطيئة بما يكفي لتكلفة صفرية."],
    ["A missed or failed run is re-fired by the supervisor and shows in the Jobs tab. A school never waits on a silent job.", "المهمة الفائتة أو الفاشلة يعيدها المراقب وتظهر في تبويب المهام. فلا تنتظر مدرسة مهمة صامتة."],
    { code: ["support/lanes.tsx Jobs"], issues: ["kun#277"] },
  ),
  "It asks the hogwarts inbox": d(
    ["A cursor remembers the last item, so each run asks only for what is new.", "مؤشر يتذكر آخر عنصر، فيسأل كل تشغيل عن الجديد فقط."],
    ["A refused or missing token stops the pull and the job says which. Items stay in the inbox.", "الرمز المرفوض أو الغائب يوقف السحب وتقول المهمة أيهما. وتبقى العناصر في الصندوق."],
    { issues: ["kun#277"] },
  ),
  "Is the item new?": d(
    ["Pulling the same item twice would open two cases for one question.", "سحب العنصر نفسه مرتين يفتح حالتين لسؤال واحد."],
    ["If the cursor is lost, the case id still matches, so an old item is not opened again.", "إن ضاع المؤشر بقي معرّف الحالة مطابقاً، فلا يُفتح عنصر قديم ثانية."],
    undefined,
    ["It tells a new item from one already pulled, by its id and the cursor.", "تفرّق بين عنصر جديد وآخر سُحب بمعرّفه والمؤشر."],
  ),
  "It is skipped": d(
    ["There is nothing to do for an item that already has a case.", "لا شيء يُفعل لعنصر له حالة."],
    ["Nothing can fail here.", "لا شيء يفشل هنا."],
  ),
  "A case is opened, its text masked": d(
    ["The public repo and the open models must never see a name or a PIN. The raw text stays in one private file.", "يجب ألا يرى المستودع العام ولا النماذج المفتوحة اسماً أو PIN. ويبقى النص الأصلي في ملف خاص واحد."],
    ["If the scrub gate flags the text, the case is blocked, not trimmed, and a person looks at it.", "إن علّمت بوابة التنقية النص حُجبت الحالة ولم تُقصّ، وينظر فيها شخص."],
    { code: ["support/view.ts waitingCases"], issues: ["kun#277"] },
  ),
  "Voice and video become text": d(
    ["Sound is the biggest share of asks. Turning it to text lets the same triage handle everything.", "الصوت أكبر حصة من الطلبات. وتحويله إلى نص يتيح لفرز واحد معالجة كل شيء."],
    ["A file that cannot be fetched or decoded is given up after a few tries, and the case goes on without it.", "الملف الذي لا يُجلب أو لا يُفكّ يُترك بعد محاولات، وتمضي الحالة دونه."],
    { code: ["support/view.ts MEDIA_KINDS"], issues: ["kun#277"] },
  ),
  "Screenshots are described": d(
    ["Many problems are only a picture of a screen. A short description gives the triage something to match.", "كثير من المشاكل مجرد صورة شاشة. والوصف القصير يعطي الفرز ما يطابقه."],
    ["This runs only when intake is switched on. Otherwise the case keeps the picture and waits for a person.", "يعمل فقط حين يُفعَّل الاستقبال. وإلا بقيت الصورة مع الحالة وانتظرت شخصاً."],
    { issues: ["kun#277"] },
  ),
  "The reading is saved privately": d(
    ["The transcript can hold names. It lives under the case on this Mac and never in the repo.", "قد يحوي التفريغ أسماء. فيبقى تحت الحالة على هذا الحاسوب ولا يدخل المستودع."],
    ["If the scrub gate flags the reading, it is kept but not passed on, and the case is marked blocked.", "إن علّمت بوابة التنقية القراءة بقيت ولم تُمرَّر، وعُلّمت الحالة محجوبة."],
    { code: ["support/actions.rs support_formula"] },
  ),
  "Reading is yours to switch on": d(
    ["Reading someone's chats is a decision for a person. The switch is off until you turn it on.", "قراءة محادثات أحد قرار يتخذه شخص. والمفتاح مطفأ حتى تشغّله."],
    ["If the file cannot be read when you switch it on, the switch stays on and the banner shows the reason.", "إن تعذّرت قراءة الملف حين تشغّله بقي المفتاح مشغَّلاً وأظهر الشريط السبب."],
    { code: ["support/actions.rs support_groups_set"] },
  ),
  "The reader checks itself in the background": d(
    ["A reader that runs where it cannot read only makes noise. The gates keep it quiet until it can work.", "قارئ يعمل حيث لا يقرأ لا يصدر إلا ضجيجاً. والشروط تُسكته حتى يستطيع العمل."],
    ["A tick that fails is recorded and tried again on the next one. It never crashes the app.", "التشغيل الفاشل يُسجَّل ويُعاد في التالي. ولا يوقف التطبيق."],
    { code: ["support/reader.rs tick_with"] },
  ),
  "A banner says what is wrong": d(
    ["Silence looks the same as a quiet day. A banner tells the two apart.", "الصمت يشبه يوماً هادئاً. والشريط يفرّق بينهما."],
    ["The banner states what it knows. If it cannot tell, it says it cannot tell.", "يقول الشريط ما يعرفه. وإن لم يعرف قال إنه لا يعرف."],
    { code: ["support/view.ts noticeText"] },
  ),
}

export const TRIAGE_DETAIL: Record<string, StepDetail> = {
  "A new case waits at ingest": d(
    ["Ingest is the first of nine stages, so every case starts in the same place and moves in order.", "الاستقبال أول تسع مراحل، فتبدأ كل حالة من المكان نفسه وتمضي بالترتيب."],
    ["A case stuck here is shown with its age. A person can pin its stage or close it.", "الحالة العالقة هنا تظهر بعمرها. ويستطيع شخص تثبيت مرحلتها أو إغلاقها."],
    { code: ["support/view.ts PIN_STAGES"] },
  ),
  "Keywords look first": d(
    ["Most cases are old questions. Plain code answers them for nothing and never hallucinates.", "معظم الحالات أسئلة قديمة. والشيفرة العادية تجيب عنها بلا كلفة ولا تهلوس."],
    ["A miss is not an error: the case goes on to the model. A wrong hit is caught because only a live entry counts.", "الإخفاق ليس خطأ: تمضي الحالة إلى النموذج. والإصابة الخاطئة تُلتقط لأن المدخل الحي وحده يُعتدّ به."],
    { code: ["support/keywords.rs derive_keywords"] },
  ),
  "Does a guide or a live answer fit?": d(
    ["A fit means a person already solved this. Asking a model again would cost money and risk a worse answer.", "المطابقة تعني أن شخصاً حلّ هذا من قبل. وسؤال النموذج ثانية يكلّف ويخاطر بجواب أسوأ."],
    ["A draft entry never counts as a fit. Only a live, scrubbed one does.", "المدخل المسودة لا يُعدّ مطابقة. والمدخل الحي المنقّى وحده يُعدّ."],
    { page: "support-line-knowledge" },
    ["It checks the guides and the live knowledge entries for the case's words.", "تفحص الأدلة ومداخل المعرفة الحية لكلمات الحالة."],
  ),
  "The case is a guide": d(
    ["A guide verdict costs no model call and goes straight to the draft.", "حكم الدليل لا يكلّف نداء نموذج ويذهب مباشرة إلى المسودة."],
    ["If the answer turns out wrong, the person marks the reply down and the entry is reviewed or retired.", "إن ظهر أن الجواب خاطئ قيّم الشخص الرد سلباً فيُراجَع المدخل أو يُسحب."],
    { code: ["support/view.ts MARKS"] },
  ),
  "Haiku reads the case": d(
    ["When keywords do not decide, a small fast model can: it reads the masked case and picks one of three kinds.", "حين لا تحسم الكلمات يحسم نموذج صغير سريع: يقرأ الحالة المقنَّعة ويختار نوعاً من ثلاثة."],
    ["A timeout or an unsure answer counts as a try. After three the case waits for a person, and nothing is guessed.", "المهلة أو الجواب غير المؤكد يُحسب محاولة. وبعد ثلاث تنتظر الحالة شخصاً ولا يُخمَّن شيء."],
    { issues: ["kun#341"] },
  ),
  "Guide, change or both?": d(
    ["A reply fixes the question, a change fixes the cause. Naming which one is needed keeps the two apart.", "الرد يحل السؤال والتعديل يحل السبب. وتسمية المطلوب تفصل بينهما."],
    ["A low confidence waits for a person. The model never invents a feature that the guides and the code do not show.", "الثقة المنخفضة تنتظر شخصاً. ولا يخترع النموذج ميزة لا تُظهرها الأدلة ولا الشيفرة."],
    { issues: ["kun#341"] },
    ["It decides whether the case needs an answer, a product change, or both.", "تقرر هل تحتاج الحالة جواباً أو تعديلاً في المنتج أو كليهما."],
  ),
  "An answer exists": d(
    ["Pointing to what exists is the fastest and safest reply.", "الإشارة إلى الموجود أسرع رد وأكثره أماناً."],
    ["If the guide it points to is gone, the case returns to a person.", "إن اختفى الدليل الذي يشير إليه عادت الحالة إلى شخص."],
    { code: ["support/actions.rs support_guides"] },
  ),
  "The product needs a change": d(
    ["Some questions are really bugs. A work order carries the links to the case, never its text, so nothing private leaves.", "بعض الأسئلة في الحقيقة أعطال. وأمر العمل يحمل روابط الحالة لا نصها، فلا يخرج شيء خاص."],
    ["Until the trial or live switch is on, the order is written to a private outbox file instead of a GitHub issue.", "إلى أن يُفعَّل مفتاح التجربة أو الحياة يُكتب الأمر في ملف خاص بدل قضية على GitHub."],
    { issues: ["kun#341"], page: "support-line-diagnose" },
  ),
  "Answer now and mark the fix": d(
    ["The person should not wait for engineering to get help. The reply goes now and the fix follows.", "لا ينتظر الشخص المهندسين ليحصل على مساعدة. يخرج الرد الآن ويتبعه الإصلاح."],
    ["If the reply cannot be drafted, the case is held as a change only.", "إن تعذّرت صياغة الرد حُجزت الحالة تعديلاً فقط."],
    { issues: ["kun#341"] },
  ),
  "Three tries, then a person": d(
    ["A loop that retries forever hides a problem. Three tries is enough to rule out a bad moment.", "الحلقة التي تعيد للأبد تخفي مشكلة. وثلاث محاولات تكفي لاستبعاد لحظة سيئة."],
    ["The case shows in the Waiting tab with its reason, and a person can retry or decide.", "تظهر الحالة في تبويب الانتظار مع سببها، ويستطيع شخص إعادة المحاولة أو القرار."],
    { code: ["support/view.ts isWaitingOnMe"] },
  ),
  "The door and the verdict": d(
    ["Knowing where a case came from and what it needs tells you what to do before you open it.", "معرفة مصدر الحالة وما تحتاجه تقول لك ما تفعل قبل أن تفتحها."],
    ["A case with no verdict yet shows neither label. It has not been classified.", "الحالة التي بلا حكم بعد لا تظهر عليها أي علامة. لم تُصنَّف."],
    { code: ["support/view-words.ts verdictLabel"] },
  ),
  "The deadline clock": d(
    ["Support is a clock. The tightest deadline first keeps the worst case from being the one that waits.", "الدعم ساعة. والأقرب موعداً أولاً يمنع أن تكون الأسوأ هي المنتظرة."],
    ["A case with no deadline sorts last, so a missing deadline never hides one that is due.", "الحالة بلا موعد تأتي أخيراً، فلا يُخفي غياب موعد حالة مستحقة."],
    { code: ["support/view.ts atRiskCases"] },
  ),
  "The cases waiting for you": d(
    ["The agent has done what it can. This list is what only a person can decide.", "أنجز الوكيل ما يستطيع. وهذه القائمة ما لا يقرره إلا شخص."],
    ["An empty list means nothing waits on you, not that the loop has stopped. The Jobs tab shows that.", "القائمة الفارغة تعني أنه لا شيء ينتظرك لا أن الحلقة توقفت. ويُظهر ذلك تبويب المهام."],
    { code: ["support/view.ts waitingCases"], page: "support-line-subs" },
  ),
}
