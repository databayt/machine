// docs/stations/department/marketing-social — the Social part of the Marketing folder: its card, its tabs and its ready requests.
// Written from kun/departments/marketing/pack.json (subs.social), settings.json (the tabs) and its formulas.
import type { Page } from "../../config.ts"
import { B, C, part, ready, S, T } from "../helpers.ts"
import { SOCIAL_LINE_ID } from "../social-line.ts"
import { sprintRunId, sprintRunPage } from "../sprint-run.ts"

const ID = "order-department-marketing"

export const MARKETING_SOCIAL: Page[] = [
  {
    id: `${ID}-social`,
    parent: ID,
    title: T("Social", "السوشيال ميديا"),
    lead: T(
      "Social makes sure every planned post goes out on time and is measured: the week's calendar, a post from topic to the approval gate, carousels, the review of drafts, the stock of scheduled posts, publishing, paid boosts and the numbers. Marketing opens on this part.",
      "السوشيال ميديا تضمن أن يخرج كل منشور مخطط في موعده ويُقاس: تقويم الأسبوع، ومنشوراً من الموضوع حتى بوابة الاعتماد، والكاروسيل، ومراجعة المسودات، ومخزون المنشورات المجدولة، والنشر، والترويج المدفوع، والأرقام. ويفتح التسويق على هذا الجزء.",
    ),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-social-week`, "CalendarDays", "What to publish this week.", "ماذا ننشر هذا الأسبوع."),
          C(`${ID}-social-run`, "Workflow", "One post, up to the approval gate.", "منشور واحد، حتى بوابة الاعتماد."),
          C(`${ID}-social-carousel`, "GalleryHorizontal", "A multi-slide carousel for a brand.", "كاروسيل متعدد الشرائح لعلامة."),
          C(`${ID}-social-approve`, "ClipboardCheck", "Bring waiting drafts to the queue.", "أحضر المسودات المنتظرة إلى الطابور."),
          C(`${ID}-social-publish`, "Send", "Send the approved posts out.", "أرسل المنشورات المعتمدة."),
          C(`${ID}-social-measure`, "ChartColumn", "How the latest posts did.", "كيف كان أداء آخر المنشورات."),
          C(`${ID}-social-refill`, "Layers", "Ready waiting drafts so the stock stays above three weeks.", "جهّز المسودات المنتظرة ليبقى المخزون فوق ثلاثة أسابيع."),
          C(sprintRunId(`${ID}-social`), "Workflow", "The sprint, its standard issues and prompts, the issue door, and the first run.", "السبرنت وقضاياه وأوامره القياسية، وباب القضايا، والتشغيل الأول."),
        ],
      },
      ...part({
        owns: [
          T("The week's slots per brand: the calendar.", "خانات الأسبوع لكل علامة: التقويم."),
          T("The approval step in the review queue.", "خطوة الاعتماد في طابور المراجعة."),
          T("The scheduled-post queue and its stock.", "طابور المنشورات المجدولة ومخزونه."),
          T("Carousel decks and their rendered slides.", "سلايدات الكاروسيل وشرائحها المرسومة."),
          T("The numbers of the published posts, and the paid boosts.", "أرقام المنشورات المنشورة، والترويج المدفوع."),
        ],
        not: [
          T("Writing the words of a post is Content's. Social takes the written draft through approval, publishing and the numbers.", "كتابة كلام المنشور للمحتوى. والسوشيال ميديا تأخذ المسودة المكتوبة عبر الاعتماد والنشر والأرقام."),
          T("Creating a brand's account or renewing its Page token is Brand's.", "إنشاء حساب العلامة أو تجديد توكن صفحتها للهوية."),
          T("Making a film or a reel is Video's.", "صنع الفيلم أو الريل للفيديو."),
        ],
        numbers: [
          T("The result: messages that start from a post.", "النتيجة: الرسائل التي تبدأ من منشور."),
          T("The lead: approved posts in stock. The floor is three weeks.", "المؤشر السابق: المنشورات المعتمدة في المخزون. والحد الأدنى ثلاثة أسابيع."),
        ],
        runs: [
          T("Sunday: the week's slots are planned per brand, and waiting drafts are readied so the stock stays above three weeks.", "الأحد: تُخطَّط خانات الأسبوع لكل علامة، وتُجهَّز المسودات المنتظرة ليبقى المخزون فوق ثلاثة أسابيع."),
          T("Monday: the week's draft briefs are filed from the content pillars.", "الاثنين: تُسجَّل أوصاف مسودات الأسبوع من محاور المحتوى."),
          T("Every day: what has waited for a yes longer than three days is named.", "كل يوم: يُسمّى ما انتظر الموافقة أكثر من ثلاثة أيام."),
          T("Friday: the social line of the marketing review, messages from posts and the stock.", "الجمعة: سطر السوشيال ميديا في مراجعة التسويق، الرسائل من المنشورات والمخزون."),
          T("Mkan's TikTok line (sweep, numbers, posting and uploads) runs as jobs of this part.", "وخط تيك توك لمكان (المسح والأرقام والنشر والرفع) يعمل مهامَّ لهذا الجزء."),
        ],
        menu: [
          T("Queue: the scheduled posts as rows. Move, pause or edit one; a boosted post shows “AD $N”.", "الطابور: المنشورات المجدولة صفوفاً. انقل أحدها أو أوقفه أو عدّله، والمنشور المموّل يظهر عليه «AD $N»."),
          T("Post: one post with its brand, channel and format. Its editor adds an ad, switches it on or off, and changes its dollars and days.", "المنشور: منشور واحد بعلامته وقناته وشكله. ومحرّره يضيف إعلاناً ويشغّله أو يوقفه ويغيّر دولاراته وأيامه."),
          T("Calendar and Media: the week's slots, and the pictures and videos of each post.", "التقويم والوسائط: خانات الأسبوع، وصور كل منشور وفيديوهاته."),
          T("Measure: the numbers of the published posts.", "القياس: أرقام المنشورات المنشورة."),
          T("Ads: every paid boost with its state, spend, reach and plays. Only a published video post can be boosted.", "الإعلانات: كل ترويج مدفوع بحالته وإنفاقه ووصوله ومشاهداته. ولا يُموَّل إلا منشور فيديو منشور."),
          T("An ad runs at least $1 a day, at most $50 in all, for 1 to 30 days. Meta refuses targeting Sudan.", "الإعلان دولار في اليوم على الأقل، و50 دولاراً على الأكثر، من يوم إلى 30 يوماً. وMeta ترفض استهداف السودان."),
          T("Jobs: the jobs of this part, with a button to run each now.", "المهام: مهام هذا الجزء، مع زر لتشغيل كل منها الآن."),
        ],
      }),
      { head: T("How the line works", "كيف يعمل الخط"), cards: [C(SOCIAL_LINE_ID, "Share2", "From an order to a digest, with the live controls of each step.", "من الطلب إلى الملخص، مع التحكم المباشر بكل خطوة.")] },
      {
        head: T("Gates", "البوابات"),
        items: [
          T("A post is published only with the owner's recorded yes, through publishing. The craft gate and media-qa are to take that yes over (kun#376).", "لا يُنشر منشور إلا بموافقة المالك المسجّلة، وعبر النشر. وستتولى بوابة الصنعة وmedia-qa هذه الموافقة (kun#376)."),
          T("A draft changed after its approval is approved again before it goes.", "المسودة التي تتغير بعد اعتمادها تُعتمد ثانية قبل أن تخرج."),
          T("TikTok posts and uploads ask for a yes before they run.", "نشر تيك توك ورفعه يطلبان موافقة قبل التشغيل."),
          T("An ad is created planned, and spends nothing until someone switches it on.", "يُنشأ الإعلان مخططاً، ولا ينفق شيئاً حتى يشغّله أحد."),
        ],
      },
    ],
  },
  ready(`${ID}-social`, "week", T("Week's calendar", "تقويم الأسبوع"), T("For planning what a brand publishes this week. You get a plan, and nothing is written or published.", "لتخطيط ما تنشره علامة هذا الأسبوع. تصلك خطة، ولا يُكتب شيء ولا يُنشر."), {
    flow: [
      S("start", "You choose the brand", "تختار العلامة"),
      S("step", "It reads what was published and what slipped", "يقرأ ما نُشر وما تأخر"),
      S("step", "It puts the drafts that wait into the slots first", "يضع المسودات المنتظرة في الخانات أولاً"),
      S("step", "It plans a new draft only where none fits", "يخطّط مسودة جديدة حيث لا تناسب أي مسودة"),
      S("end", "A table for the week, and one question for you", "جدول للأسبوع، وسؤال واحد لك"),
    ],
    say: [T("“This week's calendar”", "«تقويم الأسبوع»"), T("“What do we publish this week?”", "«ماذا ننشر هذا الأسبوع؟»")],
    needs: [T("The brand: Balqalam, Mkan or Databayt. Balqalam if you do not choose.", "العلامة: Balqalam أو Mkan أو Databayt. وBalqalam إن لم تختر.")],
    rules: [
      T("It plans only: no copy, no media, no publishing.", "يخطّط فقط: لا نص ولا وسائط ولا نشر."),
      T("A topic comes from something real: a feature that ships, a result, a question people ask. No invented number or date.", "الموضوع من شيء حقيقي: ميزة صدرت أو نتيجة أو سؤال يسأله الناس. ولا رقم ولا تاريخ مختلَق."),
      T("Each Balqalam slot names the reader and the one doubt it answers. The same doubt is not answered twice in a week.", "كل خانة Balqalam تسمّي القارئ والشك الواحد الذي تجيب عنه. ولا يُجاب الشك نفسه مرتين في أسبوع."),
      T("One slot a week is a share kit. Fewer, better slots beat a full week.", "خانة واحدة كل أسبوع حزمة مشاركة. وخانات أقل وأجود خير من أسبوع ممتلئ."),
    ],
  }),
  ready(`${ID}-social`, "run", T("Post, end to end", "منشور كامل"), T("For taking one post all the way to the approval gate.", "لأخذ منشور واحد كله حتى بوابة الاعتماد."), {
    flow: [
      S("start", "You give the brand, the channel and the topic", "تعطي العلامة والقناة والموضوع"),
      S("step", "It picks a slot on the calendar", "يختار خانة في التقويم"),
      S("step", "It writes the copy, Arabic first, English mirrored", "يكتب النص بالعربية أولاً ثم الإنجليزية"),
      S("step", "It makes the media", "يصنع الوسائط"),
      S("step", "It puts the draft in the review queue", "يضع المسودة في طابور المراجعة"),
      S("end", "It stops at the gate: you approve, change or drop", "يتوقف عند البوابة: تعتمد أو تعدّل أو تحذف"),
    ],
    say: [T("“A post, start to finish”", "«منشور من البداية للنهاية»"), T("“Run a social post”", "«شغّل منشور تواصل»")],
    needs: [
      T("The topic, in one line.", "الموضوع، في سطر واحد."),
      T("The brand and the channel. Balqalam on Facebook if you do not choose.", "العلامة والقناة. وBalqalam على Facebook إن لم تختر."),
      T("The repo, hogwarts if you do not choose.", "المستودع، وهو hogwarts إن لم تختر."),
    ],
    rules: [
      T("It stops at the approval gate. Nothing is published before a recorded human yes.", "يتوقف عند بوابة الاعتماد. ولا يُنشر شيء قبل موافقة بشرية مسجّلة."),
      T("Delivery goes only through publishing.", "التسليم يمرّ عبر النشر وحده."),
      T("Claims only from what the product does. No real names, faces or data of students or parents. No invented number, price or date.", "لا ادعاء إلا مما يفعله المنتج. ولا أسماء ولا وجوه ولا بيانات حقيقية للطلاب أو أولياء الأمور. ولا رقم ولا سعر ولا تاريخ مختلَق."),
    ],
  }),
  ready(`${ID}-social`, "carousel", T("Carousel", "كاروسيل"), T("For a multi-slide post that explains one thing.", "لمنشور متعدد الشرائح يشرح أمراً واحداً."), {
    flow: [
      S("start", "You give the brand and what the carousel explains", "تعطي العلامة وما يشرحه الكاروسيل"),
      S("step", "It reads the code and docs behind each claim", "يقرأ الشيفرة والوثائق خلف كل ادعاء"),
      S("step", "It writes the deck: Arabic first, one idea per slide", "يكتب السلايدات: بالعربية أولاً، وفكرة لكل شريحة"),
      S("step", "It draws the slides at the platform sizes", "يرسم الشرائح بمقاسات المنصة"),
      S("end", "The slides and the deck text, marked not approved", "الشرائح ونص السلايدات، معلّمة بأنها غير معتمدة"),
    ],
    say: [T("“Make a carousel”", "«اعمل كاروسيل»"), T("“Slides for Instagram”", "«سلايدات للانستغرام»")],
    needs: [
      T("The brand: Balqalam, Mkan or Databayt. Balqalam if you do not choose.", "العلامة: Balqalam أو Mkan أو Databayt. وBalqalam إن لم تختر."),
      T("What the carousel explains, in one line.", "ما يشرحه الكاروسيل، في سطر واحد."),
    ],
    rules: [
      T("It stops at the review queue. Approval is the owner's.", "يتوقف عند طابور المراجعة. والاعتماد للمالك."),
      T("Claims only from what the product does, with the file named.", "لا ادعاء إلا مما يفعله المنتج، مع ذكر الملف."),
      T("No real names, faces or data of students or parents. No invented number or date.", "لا أسماء ولا وجوه ولا بيانات حقيقية للطلاب أو أولياء الأمور. ولا رقم ولا تاريخ مختلَق."),
    ],
  }),
  ready(`${ID}-social`, "approve", T("Review the drafts", "راجع المسودات"), T("For the drafts that wait for a human yes.", "للمسودات التي تنتظر موافقة بشرية."), {
    flow: [
      S("start", "You choose the brand", "تختار العلامة"),
      S("step", "It brings the waiting drafts to the review queue", "يحضر المسودات المنتظرة إلى طابور المراجعة"),
      S("step", "It checks each draft against the copy rules", "يفحص كل مسودة وفق قواعد الصياغة"),
      S("step", "It reads each draft to you", "يقرأ لك كل مسودة"),
      S("end", "A numbered list, and you say approve, change or drop", "قائمة مرقّمة، وتقول: اعتمد أو عدّل أو احذف"),
    ],
    say: [T("“Review the drafts”", "«راجع المسودات»"), T("“What waits for approval?”", "«ما ينتظر الاعتماد؟»")],
    needs: [T("The brand: Balqalam, Mkan or Databayt. Balqalam if you do not choose.", "العلامة: Balqalam أو Mkan أو Databayt. وBalqalam إن لم تختر.")],
    rules: [
      T("It only stages the drafts. Only the owner records a yes or a no.", "يجهّز المسودات فقط. والمالك وحده يسجّل نعم أو لا."),
      T("It never approves for the owner, and never edits a draft after it is approved.", "لا يعتمد عن المالك أبداً، ولا يعدّل مسودة بعد اعتمادها."),
      T("No real names, faces or data of students or parents in any draft.", "لا أسماء ولا وجوه ولا بيانات حقيقية للطلاب أو أولياء الأمور في أي مسودة."),
    ],
  }),
  ready(`${ID}-social`, "publish", T("Publish approved", "انشر المعتمد"), T("For sending the approved drafts to their channels.", "لإرسال المسودات المعتمدة إلى قنواتها."), {
    flow: [
      S("start", "You choose the brand", "تختار العلامة"),
      S("step", "It lists the approved drafts", "يعدّد المسودات المعتمدة"),
      S("ask", "Does the draft have a recorded yes, unchanged since?", "هل للمسودة موافقة مسجّلة، ولم تتغير بعدها؟", undefined, undefined, [
        B("no", "لا", [S("end", "It skips the draft and says why in the table", "يتخطى المسودة ويذكر السبب في الجدول")]),
        B("yes", "نعم", [S("step", "It delivers it, now or on its own schedule", "يسلّمها الآن أو في موعدها")]),
      ]),
      S("end", "A table of published and skipped, with each live link", "جدول بالمنشور والمتخطّى، مع رابط كل منشور حي"),
    ],
    say: [T("“Publish the approved posts”", "«انشر المعتمد»"), T("“Post the approved”", "«انشر المنشورات المعتمدة»")],
    needs: [T("The brand: Balqalam, Mkan or Databayt. Balqalam if you do not choose.", "العلامة: Balqalam أو Mkan أو Databayt. وBalqalam إن لم تختر.")],
    rules: [
      T("It refuses a draft without a recorded yes.", "يرفض أي مسودة بلا موافقة مسجّلة."),
      T("It publishes nothing that was changed after its approval.", "لا ينشر ما تغيّر بعد اعتماده."),
      T("Delivery goes only through publishing, never by hand.", "التسليم يمرّ عبر النشر وحده، لا باليد أبداً."),
    ],
  }),
  ready(`${ID}-social`, "measure", T("Post numbers", "أداء المنشورات"), T("For reading back how the latest posts did.", "لقراءة أداء آخر المنشورات."), {
    flow: [
      S("start", "You choose the brand and the channel", "تختار العلامة والقناة"),
      S("step", "It reads the numbers the channel gave", "يقرأ الأرقام التي أعطتها القناة"),
      S("ask", "Is there enough data to judge a post?", "هل البيانات كافية للحكم على منشور؟", undefined, undefined, [
        B("no", "لا", [S("step", "It writes “too early” for that post", "يكتب «مبكر جداً» لذلك المنشور")]),
        B("yes", "نعم", [S("step", "It compares reach, engagement and visits", "يقارن الوصول والتفاعل والزيارات")]),
      ]),
      S("end", "One line, a table, and what to do more of or stop", "سطر واحد، وجدول، وما نزيده وما نوقفه"),
    ],
    say: [T("“How did the posts do?”", "«كيف كان أداء المنشورات؟»"), T("“Did anyone see it?”", "«هل شاهدها أحد؟»")],
    needs: [T("The brand and the channel. Balqalam on Facebook if you do not choose.", "العلامة والقناة. وBalqalam على Facebook إن لم تختر.")],
    rules: [
      T("Numbers only: it writes no copy and publishes nothing.", "أرقام فقط: لا يكتب نصاً ولا ينشر شيئاً."),
      T("Only numbers the channel gave. Never rounded up, never guessed.", "الأرقام التي أعطتها القناة فقط. لا تُقرَّب لأعلى ولا تُخمَّن."),
      T("Test posts are left out, and it says how many.", "تُستبعد منشورات الاختبار، ويذكر كم استبعد."),
      T("Conversations with school decision-makers come first, reach second. If nobody counted them, it writes “not counted”, never 0.", "محادثات أصحاب القرار في المدارس أولاً، ثم الوصول. وإن لم يحصها أحد يكتب «لم تُحسب» لا صفراً."),
    ],
  }),
  ready(`${ID}-social`, "refill", T("Refill the queue", "عبّئ الطابور"), T("For keeping a brand's scheduled posts above three weeks, by readying waiting drafts so a person only has to approve them.", "لإبقاء منشورات العلامة المجدولة فوق ثلاثة أسابيع، بتجهيز المسودات المنتظرة حتى لا يبقى على الشخص إلا اعتمادها."), {
    flow: [
      S("start", "You choose the brand, or Sunday's job does", "تختار العلامة، أو تختارها مهمة الأحد"),
      S("step", "It reads the stock and how many posts are owed to the three-week floor", "يقرأ المخزون وكم منشوراً ينقص عن حد الأسابيع الثلاثة"),
      S("step", "It takes the waiting drafts in order, lowest number first", "يأخذ المسودات المنتظرة بالترتيب، الأصغر رقماً أولاً"),
      S("step", "For each one it writes the slides and a short caption, Arabic first", "لكل منها يكتب الشرائح وكابشناً قصيراً، بالعربية أولاً"),
      S("ask", "Does the craft gate pass the caption?", "هل تمرّر بوابة الصنعة الكابشن؟", undefined, undefined, [
        B("no", "لا", [S("step", "It rewrites; after two refusals it leaves that draft and takes the next", "يعيد الكتابة، وبعد رفضين يترك تلك المسودة ويأخذ التالية")]),
        B("yes", "نعم", [S("step", "The draft waits in the queue for a yes", "تنتظر المسودة في الطابور موافقة")]),
      ]),
      S("end", "The drafts readied and skipped, and the stock before and after", "المسودات التي جُهّزت والتي تُخطّيت، والمخزون قبل وبعد"),
    ],
    say: [T("“Refill the queue”", "«عبّئ الطابور»"), T("“Top up the post stock”", "«زد مخزون المنشورات»")],
    needs: [
      T("The brand: Balqalam or Mkan. Balqalam if you do not choose.", "العلامة: Balqalam أو Mkan. وBalqalam إن لم تختر."),
      T("How many, if you care. The stock gap if you do not choose, and at least 3.", "كم منشوراً، إن أردت. وفجوة المخزون إن لم تختر، وثلاثة على الأقل."),
    ],
    rules: [
      T("It readies only. It never approves, schedules or publishes. A person approves in the Kun app.", "يجهّز فقط. لا يعتمد ولا يجدول ولا ينشر أبداً. والشخص يعتمد في تطبيق Kun."),
      T("A caption is at most 300 characters, with the hook in the first 125 and no link.", "الكابشن 300 حرف على الأكثر، والخطّاف في أول 125 حرفاً، وبلا رابط."),
      T("A draft that wants a screen or a video gets its slides now, and the capture is noted as owed.", "المسودة التي تحتاج لقطة شاشة أو فيديو تأخذ شرائحها الآن، ويُسجَّل التصوير ديناً عليها."),
      T("Facts only from the draft and its spotlight. No real names, faces or data of students or parents.", "الوقائع من المسودة وبطاقتها فقط. ولا أسماء ولا وجوه ولا بيانات حقيقية للطلاب أو أولياء الأمور."),
    ],
  }),
  sprintRunPage(`${ID}-social`, T("social", "السوشيال ميديا"), {
    issue: "kun#396",
    happened: [
      T("12-12, 15:22. The sprint job picked kun#396 (P0): rewrite each post for its platform when the variants are made, with a rule table of tweak, share or skip.", "12-12، 15:22. اختارت مهمة السبرنت kun#396 (P0): إعادة صياغة كل منشور لمنصته عند صنع النسخ، بجدول قواعد: تعديل أو مشاركة أو تخطٍّ."),
      T("The prompt compiler wrote its prompt, but the issue door refused the task and closed it.", "كتب مُعدّ الأوامر أمرها، لكن باب القضايا رفض المهمة وأغلقها."),
      T("Its Metric section says “Publish success rate”, and the rule that keeps publishing for Abdout matched the word.", "قسم المقياس فيها يقول «نسبة نجاح النشر»، وقاعدة إبقاء النشر لعبدوت طابقت الكلمة."),
      T("Every social task carries that metric, so every one would have been refused.", "كل مهام السوشيال تحمل هذا المقياس، فكانت ستُرفض كلها."),
      T("The door now skips the Metric section; a task that really asks to publish is still refused. kun#396 was reopened and runs at the next check.", "صار الباب يقرأ ما تطلبه المهمة ويتخطى قسم المقياس، وما يطلب النشر فعلاً ما زال يُرفض. وأُعيد فتح kun#396 فتعمل في فحص الباب التالي."),
    ],
    taught: [
      T("A metric names what is measured; it is never an order.", "المقياس يسمّي ما يُقاس، ولا يكون أمراً أبداً."),
      T("A refusal closes the issue, so a wrong refusal needs a person to reopen it. The Issues tab shows it.", "الرفض يغلق القضية، فالرفض الخاطئ يحتاج شخصاً يعيد فتحها. وتُظهره تبويبة القضايا."),
      T("Posting itself never runs on the door: the loop publishes, under its gates, and the build tasks only build.", "النشر نفسه لا يعمل عبر الباب أبداً: الحلقة تنشر ضمن بواباتها، ومهام البناء تبني فقط."),
    ],
  }),
]
