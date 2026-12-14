// docs/stations/social-chart — the Social line as long charts, four pages: the order and the master post, the variants and the gate, the
// queue and the drain, the digest. Every card cites the code that does it (pure.test.ts checks that it is there); a card of kun's scripts
// cites its issue (kun#376 the loops, kun#357 the social pipeline). Its dialogs are in social-detail.ts, its live controls in
// loop-switches-pure.ts. A card marked `planned` is not built yet, and `gap` is known broken.
import type { FlowStep, Phase, Status } from "../config.ts"
import { B, K, Q, T } from "./helpers.ts"

const mark = (step: FlowStep, status: Status): FlowStep => ({ ...step, status })

// ---- 1 and 2. The order, and the master post ----
const ORDER: Phase[] = [
  {
    head: T("1. An order comes in", "1. يصل الطلب"),
    steps: [
      K("A post is asked for", "يُطلب منشور", ["Three doors ask, and all three end in the same list of orders.", "ثلاثة أبواب تطلب، وكلها تنتهي في قائمة الطلبات نفسها."], "kun#357", "none", "start"),
      Q("Where does the order come from?", "من أين جاء الطلب؟", [
        B("home chat", "المحادثة", [K("You say it in the home chat", "تقولها في محادثة البداية", ["A line like “a post about the new timetable for Balqalam” is enough.", "يكفي سطر مثل «منشور عن الجدول الجديد لبلقلم»."], "kun#357")]),
        B("sprint job", "مهمة السبرنت", [K("The sprint job takes the next social task", "مهمة السبرنت تأخذ مهمة السوشيال التالية", ["When the Mac is free it takes the next open social task, writes its prompt, and the issue door runs it.", "حين يتفرغ الجهاز تأخذ مهمة السوشيال المفتوحة التالية وتكتب أمرها، وباب القضايا يشغّلها."], "kun#376")]),
        B("calendar", "التقويم", [K("A calendar slot comes due", "تحين خانة في التقويم", ["A planned slot with no draft becomes an order.", "الخانة المخططة بلا مسودة تصير طلباً."], "social/pure.ts canDraft")]),
      ]),
      K("Brands go in a fixed order", "العلامات تمضي بترتيب ثابت", ["Hogwarts (Balqalam) first, then Mkan, then Kun, then Databayt.", "هوغورتس (بلقلم) أولاً، ثم مكان، ثم كُن، ثم داتابايت."], "kun#357"),
    ],
  },
  {
    head: T("2. The master post", "2. المنشور الأصل"),
    steps: [
      K("The master is written in Arabic first", "يُكتب الأصل بالعربية أولاً", ["One text that says the whole thing once. Every platform copy comes from it.", "نص واحد يقول الأمر كله مرة واحدة. ومنه تخرج نسخ المنصات."], "social/pure.ts briefOk", "none", "start"),
      K("English mirrors it", "الإنجليزية تعكسه", ["The same meaning in English, not a free rewrite.", "المعنى نفسه بالإنجليزية، لا إعادة كتابة حرة."], "kun#357"),
      K("Media is attached to the master", "تُرفق الوسائط بالأصل", ["Pictures and video belong to the master and travel with every variant.", "الصور والفيديو تتبع الأصل وتسافر مع كل نسخة."], "social/pure.ts mediaSet"),
      K("The master waits for its variants", "الأصل ينتظر نسخه", ["It is not sent to anyone yet.", "لا يُرسل إلى أحد بعد."], "kun#357", "none", "end"),
    ],
  },
]

// ---- 3 and 4. The variants, and the gate ----
const VARIANTS: Phase[] = [
  {
    head: T("3. A variant for each platform", "3. نسخة لكل منصة"),
    steps: [
      K("Each platform is decided: tweak, share or skip", "تُحسم كل منصة: تعديل أو مشاركة أو تخطٍّ", ["Facebook, Instagram, TikTok, LinkedIn, X and the rest. The brand's own switches say which are on.", "فيسبوك وإنستغرام وتيك توك ولينكدإن وإكس وغيرها. ومفاتيح العلامة تقول أيها يعمل."], "social/pure.ts channelsFor", "none", "start"),
      Q("What does this platform get?", "ماذا تأخذ هذه المنصة؟", [
        B("tweak", "تعديل", [K("Tweak: a rewrite for this platform", "تعديل: إعادة صياغة لهذه المنصة", ["Length, tone and hashtags change. The meaning does not.", "يتغير الطول والنبرة والوسوم. ولا يتغير المعنى."], "kun#357")]),
        B("share", "مشاركة", [K("Share: the master goes as it is", "مشاركة: يخرج الأصل كما هو", ["A platform that reads like the master shares its copy.", "منصة تشبه الأصل تشارك نسخته."], "kun#357")]),
        B("skip", "تخطٍّ", [K("Skip: nothing goes to this platform", "تخطٍّ: لا شيء يذهب لهذه المنصة", ["Some posts do not suit a platform. Skipping is a choice, not a failure.", "بعض المنشورات لا يناسب منصة. والتخطي اختيار لا فشل."], "kun#357", "none", "end")]),
      ]),
      mark(K("TikTok waits for its account", "تيك توك ينتظر حسابه", ["The variant is written and held until the account is connected.", "تُكتب النسخة وتُحجز حتى يُربط الحساب."], "kun#357"), "planned"),
      mark(K("X cannot be published to yet", "لا نشر على إكس بعد", ["X has no publishing route here, so its variant is made by hand.", "لا طريق نشر لإكس هنا، فتُصنع نسخته يدوياً."], "kun#357"), "gap"),
    ],
  },
  {
    head: T("4. The auto-approve gate", "4. بوابة الاعتماد الآلي"),
    steps: [
      mark(K("The craft gate reads each variant", "بوابة الصنعة تقرأ كل نسخة", ["Spelling, tone, the brand's words, and no number or date that is made up.", "الإملاء والنبرة وكلمات العلامة، وبلا رقم أو تاريخ مختلق."], "kun#376", "none", "start"), "planned"),
      mark(K("media-qa checks the picture or video", "media-qa يفحص الصورة أو الفيديو", ["Arabic shaping, right-to-left, brand, private data and safe areas.", "تشكيل العربية والاتجاه والعلامة والبيانات الخاصة والمناطق الآمنة."], "kun#376"), "planned"),
      Q("Do both pass?", "هل تنجح الخطوتان؟", [
        B("yes", "نعم", [mark(K("It is approved with no human yes", "يُعتمد دون موافقة بشرية", ["The two checks are the gate. No person is asked, by decision of 12-12.", "الفحصان هما البوابة. ولا يُسأل شخص، بقرار 12-12."], "kun#376", "none", "end"), "planned")]),
        B("no", "لا", [mark(K("It goes back to its rewrite", "يعود إلى إعادة صياغته", ["The reason is written on it and the variant is made again.", "يُكتب السبب عليه وتُصنع النسخة من جديد."], "kun#376"), "planned")]),
      ]),
    ],
  },
]

// ---- 5, 6 and 7. The queue, the drain, the substitute ----
const QUEUE: Phase[] = [
  {
    head: T("5. A queue for each platform", "5. طابور لكل منصة"),
    steps: [
      K("Each platform has its own queue", "لكل منصة طابورها", ["An approved variant waits in the queue of its platform, in order of date.", "النسخة المعتمدة تنتظر في طابور منصتها، بترتيب التاريخ."], "social/queue-pure.ts mergeQueue", "none", "start"),
      K("A post can be paused or edited", "يمكن إيقاف المنشور أو تعديله", ["Pause holds it until someone resumes it. An edit changes its text before it goes.", "الإيقاف يحجزه حتى يستأنفه أحد. والتعديل يغيّر نصه قبل أن يخرج."], "social/queue-pure.ts canEditText"),
      K("A post can be moved to another date", "يمكن نقل المنشور إلى تاريخ آخر", ["Drag it in the Social queue; a post in its last two minutes cannot move.", "اسحبه في طابور السوشيال؛ والمنشور في آخر دقيقتين لا يتحرك."], "social/queue-pure.ts planMove"),
    ],
  },
  {
    head: T("6. The publish drain", "6. تصريف النشر"),
    steps: [
      K("The drain takes what is due", "التصريف يأخذ ما حان وقته", ["On the clock, each queue gives out the posts whose time has come.", "على الساعة يُخرج كل طابور المنشورات التي حان وقتها."], "kun#376", "none", "start"),
      Q("Did it go out?", "هل خرج؟", [
        B("yes", "نعم", [K("It is marked published", "يُعلَّم منشوراً", ["The queue shows it as done and the numbers start to count it.", "يعرضه الطابور منجزاً وتبدأ الأرقام بعدّه."], "social/queue-pure.ts stateTone")]),
        B("no", "لا", [K("It fails alone and the rest go on", "يفشل وحده ويمضي الباقي", ["One platform failing does not hold the others back.", "فشل منصة لا يحبس غيرها."], "social/pure.ts partialSend")]),
      ]),
    ],
  },
  {
    head: T("7. The substitute", "7. البديل"),
    steps: [
      K("Each publish readies one draft", "كل نشر يجهّز مسودة", ["A post that goes out asks for the next one, so the queue does not shrink.", "المنشور الذي يخرج يطلب التالي، فلا يتقلص الطابور."], "kun#357", "none", "start"),
      K("The stock keeps drafts ahead", "المخزون يُبقي المسودات في المقدمة", ["A floor of drafts per brand. Below it, orders go out.", "حد أدنى من المسودات لكل علامة. وتحته تخرج الطلبات."], "kun#357"),
      K("A short stock asks for a new post", "نقص المخزون يطلب منشوراً جديداً", ["It goes back to the first card of the line.", "يعود إلى أول بطاقة في الخط."], "kun#357", "none", "end"),
    ],
  },
]

// ---- 8. The digest ----
const DIGEST: Phase[] = [
  {
    head: T("8. A digest every 10 posts", "8. ملخص كل 10 منشورات"),
    steps: [
      K("Ten posts are counted", "تُعدّ عشرة منشورات", ["The count is per brand. The number is yours to change.", "العدّ لكل علامة. والرقم لك أن تغيّره."], "kun#376", "none", "start"),
      K("The digest reads what worked", "الملخص يقرأ ما نجح", ["Reach and reactions of the ten, next to what each one said.", "وصول وتفاعل العشرة، إلى جانب ما قاله كل منها."], "kun#376"),
      K("The digest names what to change", "الملخص يسمّي ما يتغير", ["Two or three plain changes to the template, each with its reason.", "تغييران أو ثلاثة بسيطة للقالب، لكل منها سببه."], "kun#376"),
    ],
  },
  {
    head: T("Then, the next template", "ثم القالب التالي"),
    steps: [
      K("The template gets a new version", "يأخذ القالب نسخة جديدة", ["Template v plus one: the old one is kept, so a change can be undone.", "القالب v زائد واحد: يبقى القديم فيمكن التراجع."], "kun#376", "none", "start"),
      K("The next posts use it", "المنشورات التالية تستخدمه", ["And the line goes back to its first card.", "ويعود الخط إلى بطاقته الأولى."], "kun#376", "none", "end"),
    ],
  },
]

export const SOCIAL_CHARTS: Record<"order" | "variants" | "queue" | "digest", Phase[]> = { order: ORDER, variants: VARIANTS, queue: QUEUE, digest: DIGEST }
