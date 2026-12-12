// docs/stations/social-detail — what the dialog of each card of the Social line tells (social-chart.ts), one record per page.
// Keyed by the card's English text; pure.test.ts checks that every card has an entry and none is left over.
import { d, type StepDetail } from "./support-detail-d.ts"

const LOOPS = "D-20261212-loops-on-the-clock"

export const SOCIAL_ORDER_DETAIL: Record<string, StepDetail> = {
  "A post is asked for": d(
    ["Three doors into one list means a post is never forgotten and never made twice.", "ثلاثة أبواب إلى قائمة واحدة تعني ألا يُنسى منشور ولا يُصنع مرتين."],
    ["An order with no brand waits and is asked about once. It never guesses a brand.", "الطلب بلا علامة ينتظر ويُسأل عنه مرة. ولا يُخمَّن."],
    { issues: ["kun#357", "kun#376"] },
  ),
  "Where does the order come from?": d(
    ["The place it came from decides how much is already known: a calendar slot has a topic, a chat line may have none.", "مكان الطلب يحدد ما هو معروف: خانة التقويم لها موضوع، وسطر المحادثة قد لا يكون له."],
    ["A door that is off is skipped. The other two still work.", "الباب المتوقف يُتجاوز، وتعمل البقية."],
    { issues: ["kun#357"] },
    ["It tells the home chat, the morning job and the calendar apart.", "يفرّق بين محادثة البداية والمهمة الصباحية والتقويم."],
  ),
  "You say it in the home chat": d(
    ["It is the quickest door: one line, no form.", "هو أسرع باب: سطر واحد بلا نموذج."],
    ["A line too short to carry a topic is asked back once, in your language.", "السطر الأقصر من أن يحمل موضوعاً يُسأل عنه مرة بلغتك."],
    { code: ["social/pure.ts briefOk"] },
  ),
  "The sprint job takes the next social task": d(
    ["The line's own work (the rewrite rules, the refill, the queue) is built one task at a time without anyone remembering to ask.", "عمل الخط نفسه (قواعد إعادة الصياغة والتعويض والطابور) يُبنى مهمة بعد مهمة دون أن يتذكر أحد الطلب."],
    ["If the job does not run, nothing breaks; the Jobs tab shows why it waited.", "إن لم تعمل المهمة لا ينكسر شيء، وتُظهر تبويبة المهام سبب انتظارها."],
    { issues: ["kun#376", "kun#396", LOOPS] },
  ),
  "A calendar slot comes due": d(
    ["A slot is a plan already made. Turning it into an order keeps the calendar honest.", "الخانة خطة جاهزة. وتحويلها إلى طلب يُبقي التقويم صادقاً."],
    ["A slot that is already drafted is not ordered again.", "الخانة المصاغة مسبقاً لا تُطلب مرة أخرى."],
    { code: ["social/pure.ts brandOfSlot"] },
  ),
  "Brands go in a fixed order": d(
    ["Hogwarts (Balqalam) pays first, so it is served first. The order is the Drive, written down.", "هوغورتس (بلقلم) يدفع أولاً فيُخدم أولاً. والترتيب هو الدافع مكتوباً."],
    ["When the day's limit is reached, the last brands wait for tomorrow.", "إن بلغ حد اليوم انتظرت العلامات الأخيرة للغد."],
    { issues: ["kun#357"] },
  ),
  "The master is written in Arabic first": d(
    ["Arabic is the reader of the first two brands. Starting from it keeps the English honest instead of the other way round.", "العربية قارئة أول علامتين. والبدء منها يُبقي الإنجليزية صادقة لا العكس."],
    ["A master with no topic or a topic under three letters is refused before anything is spent.", "الأصل بلا موضوع أو بموضوع أقل من ثلاثة أحرف يُرفض قبل أن يُنفق شيء."],
    { code: ["social/pure.ts briefOk"] },
  ),
  "English mirrors it": d(
    ["One meaning in two languages. A claim that exists in only one of them is a mistake.", "معنى واحد بلغتين. والادعاء الموجود في إحداهما فقط خطأ."],
    ["If the two differ, the English is written again from the Arabic.", "إن اختلفتا أُعيدت كتابة الإنجليزية من العربية."],
    { issues: ["kun#357"] },
  ),
  "Media is attached to the master": d(
    ["One picture set per post. A variant that needs a different crop gets it, not a different story.", "مجموعة صور واحدة لكل منشور. والنسخة التي تحتاج قصاً آخر تأخذه، لا قصة أخرى."],
    ["Past ten files the extras are dropped and the list says so.", "فوق عشرة ملفات تُسقط الزائدة وتقول القائمة ذلك."],
    { code: ["social/pure.ts mediaSet"] },
  ),
  "The master waits for its variants": d(
    ["Nothing leaves the master. Only a variant can be published.", "لا شيء يخرج من الأصل. والنسخة وحدها قد تُنشر."],
    ["A master with no variant after a day is shown as stuck in the queue.", "الأصل بلا نسخة بعد يوم يظهر عالقاً في الطابور."],
    { issues: ["kun#357"] },
  ),
}

export const SOCIAL_VARIANTS_DETAIL: Record<string, StepDetail> = {
  "Each platform is decided: tweak, share or skip": d(
    ["Each platform reads differently. Deciding per platform avoids one copy that suits none.", "كل منصة تُقرأ بشكل مختلف. والحسم لكل منصة يتجنب نسخة واحدة لا تناسب أحداً."],
    ["A platform that is not wired for the brand is not offered. Its switch shows off.", "منصة غير موصولة للعلامة لا تُعرض. ويظهر مفتاحها متوقفاً."],
    { code: ["social/pure.ts channelsFor"], issues: ["kun#357"] },
  ),
  "What does this platform get?": d(
    ["The three answers are the whole menu: a copy of its own, the master, or nothing.", "الأجوبة الثلاثة هي القائمة كلها: نسخة خاصة أو الأصل أو لا شيء."],
    ["An answer that is missing counts as share, never as publish-everything.", "الجواب الناقص يُعدّ مشاركة، لا نشراً للجميع."],
    { issues: ["kun#357"] },
    ["It picks one of tweak, share or skip for this platform.", "يختار تعديلاً أو مشاركة أو تخطياً لهذه المنصة."],
  ),
  "Tweak: a rewrite for this platform": d(
    ["Length and tone are the platform's, the facts are the master's.", "الطول والنبرة للمنصة، والوقائع للأصل."],
    ["A rewrite that adds a fact the master lacks is thrown out by the gate.", "إعادة الصياغة التي تضيف واقعة غائبة عن الأصل تردّها البوابة."],
    { issues: ["kun#357", LOOPS] },
  ),
  "Share: the master goes as it is": d(
    ["It costs nothing and cannot drift from the master.", "لا تكلّف شيئاً ولا تنحرف عن الأصل."],
    ["A master over a platform's length limit cannot share. It becomes a tweak.", "الأصل الأطول من حد المنصة لا يُشارك. ويصير تعديلاً."],
    { issues: ["kun#357"] },
  ),
  "Skip: nothing goes to this platform": d(
    ["A post that does not suit a platform should not be forced on it.", "المنشور الذي لا يناسب منصة لا يُفرض عليها."],
    ["A skipped platform is counted in the digest, so a platform that is always skipped shows.", "المنصة المتخطاة تُحسب في الملخص، فتظهر التي تُتخطى دائماً."],
    { issues: ["kun#357"] },
  ),
  "TikTok waits for its account": d(
    ["The copy is ready so the day the account opens, nothing is behind.", "النسخة جاهزة فإذا فُتح الحساب لم يتأخر شيء."],
    ["Until then the variant stays held and never counts as published.", "إلى ذلك الحين تبقى النسخة محجوزة ولا تُحسب منشورة."],
    { issues: ["kun#357"] },
  ),
  "X cannot be published to yet": d(
    ["There is no route to X from here, and a pretend send would lie in the numbers.", "لا طريق إلى إكس من هنا، والإرسال الوهمي سيكذب في الأرقام."],
    ["Its variant is shown as manual, to be posted by a person.", "تُعرض نسخته يدوية ينشرها شخص."],
    { issues: ["kun#357"] },
  ),
  "The craft gate reads each variant": d(
    ["It takes over the reading a person did. The same rules apply, applied every time.", "تتولى القراءة التي كان يقوم بها شخص. القواعد نفسها، تُطبَّق في كل مرة."],
    ["A gate that cannot run holds the variant. It never lets one through unread.", "البوابة التي لا تعمل تحجز النسخة. ولا تُمرّر نسخة دون قراءة."],
    { issues: ["kun#376", LOOPS] },
  ),
  "media-qa checks the picture or video": d(
    ["Text can be right while the picture is wrong: broken Arabic letters, a private face, a cut-off edge.", "قد يصح النص ويخطئ الإطار: حروف عربية مكسورة، أو وجه خاص، أو حافة مقطوعة."],
    ["It only reports. It never edits pixels. A fail sends the variant back.", "يُبلّغ فقط ولا يعدّل البكسلات. والفشل يُعيد النسخة."],
    { issues: ["kun#376", LOOPS] },
  ),
  "Do both pass?": d(
    ["Both checks together are the gate. One is not enough.", "الفحصان معاً هما البوابة. وواحد لا يكفي."],
    ["Any doubt counts as no.", "أي شك يُعدّ لا."],
    { issues: ["kun#376"] },
    ["It lets the variant through only when the craft gate and media-qa both pass.", "يمرّر النسخة فقط حين تنجح بوابة الصنعة وmedia-qa معاً."],
  ),
  "It is approved with no human yes": d(
    ["A human yes made every post wait for a person. The decision of 12-12 moves that wait to two checks that run on the clock.", "الموافقة البشرية جعلت كل منشور ينتظر شخصاً. وقرار 12-12 ينقل الانتظار إلى فحصين يعملان على الساعة."],
    ["If the decision is reversed, the review queue is still there and takes the variant.", "إن عُكس القرار بقي طابور المراجعة وأخذ النسخة."],
    { issues: ["kun#376", LOOPS] },
  ),
  "It goes back to its rewrite": d(
    ["A fixable variant should be fixed, not dropped.", "النسخة القابلة للإصلاح تُصلح لا تُسقط."],
    ["After a second fail it is skipped for this platform and the line says why.", "بعد فشل ثانٍ تُتخطى لهذه المنصة ويقول الخط السبب."],
    { issues: ["kun#376"] },
  ),
}

export const SOCIAL_QUEUE_DETAIL: Record<string, StepDetail> = {
  "Each platform has its own queue": d(
    ["A slow platform should not hold a fast one. Separate queues keep their pace separate.", "المنصة البطيئة لا ينبغي أن تحبس السريعة. والطوابير المنفصلة تُبقي إيقاعاتها منفصلة."],
    ["A queue that cannot be read shows empty and says it could not be read.", "الطابور الذي لا يُقرأ يظهر فارغاً ويقول إنه لم يُقرأ."],
    { code: ["social/queue-pure.ts mergeQueue"] },
  ),
  "A post can be paused or edited": d(
    ["With no human gate before it, a person must be able to stop a post after it. A pause is the soft brake.", "ولا بوابة بشرية قبله، فلا بد أن يستطيع شخص إيقاف المنشور بعده. والإيقاف فرملة ناعمة."],
    ["A post already sending cannot be edited. The edit control is off for it.", "المنشور الذي يُرسل الآن لا يُعدَّل. ويتوقف زر التعديل له."],
    { code: ["social/queue-pure.ts canEditText"], issues: [LOOPS] },
  ),
  "A post can be moved to another date": d(
    ["Dates change when the news changes. Moving is cheaper than deleting and redoing.", "التواريخ تتغير بتغير الأخبار. والنقل أرخص من الحذف والإعادة."],
    ["A date in the past, or within two minutes, is refused.", "التاريخ الماضي أو خلال دقيقتين يُرفض."],
    { code: ["social/queue-pure.ts isMovable", "social/pure.ts scheduleIso"] },
  ),
  "The drain takes what is due": d(
    ["Publishing on the clock is what lets nobody sit and press send.", "النشر على الساعة هو ما يُغني عن جلوس شخص للضغط على إرسال."],
    ["A missed run is caught up at the next one, oldest first.", "التشغيل الفائت يُدرك في التالي، الأقدم أولاً."],
    { issues: ["kun#376", LOOPS] },
  ),
  "Did it go out?": d(
    ["The answer comes from the platform, not from the job's guess.", "الجواب من المنصة لا من تخمين المهمة."],
    ["No answer in time counts as not sent, and it is tried again once.", "غياب الجواب في الوقت يُعدّ غير مرسل، وتُعاد المحاولة مرة."],
    { issues: ["kun#357"] },
    ["It reads whether the platform took the post.", "يقرأ هل قبلت المنصة المنشور."],
  ),
  "It is marked published": d(
    ["The mark is what the numbers and the digest count.", "العلامة هي ما تعدّه الأرقام والملخص."],
    ["A mark with no link to the post is shown as unverified.", "علامة بلا رابط للمنشور تظهر غير موثّقة."],
    { code: ["social/queue-pure.ts stateTone"] },
  ),
  "It fails alone and the rest go on": d(
    ["Facebook being down must not stop Instagram.", "تعطل فيسبوك يجب ألا يوقف إنستغرام."],
    ["A partly sent post shows which platform failed and can be sent again for that one only.", "المنشور المرسل جزئياً يُظهر المنصة الفاشلة ويُعاد إرساله لها وحدها."],
    { code: ["social/pure.ts partialSend"] },
  ),
  "Each publish readies one draft": d(
    ["One out, one in. The queue keeps its length without a count.", "واحد يخرج وواحد يدخل. فيحافظ الطابور على طوله دون عدّ."],
    ["If making the substitute fails, the stock card below catches the shortage next morning.", "إن فشل صنع البديل التقطت بطاقة المخزون النقص صباح اليوم التالي."],
    { issues: ["kun#357"] },
  ),
  "The stock keeps drafts ahead": d(
    ["A floor is a promise that tomorrow already has posts.", "الحد الأدنى وعد بأن الغد فيه منشورات."],
    ["A floor set too high wastes drafts that go stale. The digest shows how many aged.", "الحد المرتفع جداً يهدر مسودات تبلى. ويُظهر الملخص كم منها قدم."],
    { issues: ["kun#357", LOOPS] },
  ),
  "A short stock asks for a new post": d(
    ["It closes the loop: shortage becomes an order, and the line runs again.", "يُغلق الحلقة: النقص يصير طلباً، ويدور الخط من جديد."],
    ["Orders are capped per day so a bug cannot make hundreds.", "الطلبات محدودة في اليوم كي لا يصنع خطأ مئات."],
    { issues: ["kun#357"] },
  ),
}

export const SOCIAL_DIGEST_DETAIL: Record<string, StepDetail> = {
  "Ten posts are counted": d(
    ["Ten is enough to see a pattern and few enough to act on soon.", "عشرة تكفي لرؤية نمط وقليلة بما يكفي للتصرف قريباً."],
    ["A brand with fewer than ten posts waits. It never writes a digest from three.", "العلامة بأقل من عشرة منشورات تنتظر. ولا تُكتب لها خلاصة من ثلاثة."],
    { issues: ["kun#376"] },
  ),
  "The digest reads what worked": d(
    ["Numbers alone do not say why. The digest sets each post's words next to its reach.", "الأرقام وحدها لا تقول السبب. والملخص يضع كلمات كل منشور بجانب وصوله."],
    ["A platform that gave no numbers is named as unmeasured, not as zero.", "المنصة التي لم تعط أرقاماً تُسمّى غير مقيسة، لا صفراً."],
    { issues: ["kun#376", "kun#357"] },
  ),
  "The digest names what to change": d(
    ["A few changes can be tried. A long list is just read.", "بضعة تغييرات يمكن تجربتها. والقائمة الطويلة تُقرأ فقط."],
    ["A change with no reason from the numbers is dropped.", "التغيير بلا سبب من الأرقام يُحذف."],
    { issues: ["kun#376"] },
  ),
  "The template gets a new version": d(
    ["The template is what every master starts from, so improving it improves every post after.", "القالب هو ما يبدأ منه كل أصل، فتحسينه يحسّن كل منشور بعده."],
    ["A new version that does worse over the next ten is rolled back to the one before.", "النسخة الجديدة التي تسوء في العشرة التالية يُرجع عنها إلى السابقة."],
    { issues: ["kun#376", LOOPS] },
  ),
  "The next posts use it": d(
    ["The loop is only a loop if the lesson reaches the next post.", "لا تكون الحلقة حلقة إلا إن وصل الدرس إلى المنشور التالي."],
    ["Posts already in the queue keep the version they were made with.", "المنشورات التي في الطابور تبقى بالنسخة التي صُنعت بها."],
    { issues: ["kun#376"] },
  ),
}

export const SOCIAL_DETAILS = { order: SOCIAL_ORDER_DETAIL, variants: SOCIAL_VARIANTS_DETAIL, queue: SOCIAL_QUEUE_DETAIL, digest: SOCIAL_DIGEST_DETAIL }
