// docs/stations/department/marketing — the Marketing folder: its three parts and their ready requests.
// Written from kun/departments/marketing/pack.json and its formulas.
import type { Page } from "../../config.ts"
import { B, C, ready, S, T } from "../helpers.ts"

const ID = "order-department-marketing"

export const MARKETING: Page[] = [
  {
    id: ID,
    parent: "order-department",
    title: T("Marketing", "التسويق"),
    lead: T(
      "Marketing plans the calendar, drafts Arabic-first posts, builds carousels, gets approval, publishes and measures.",
      "التسويق يخطّط التقويم، ويصوغ منشورات تبدأ بالعربية، ويبني الكاروسيل، ويطلب الاعتماد، وينشر ويقيس.",
    ),
    blocks: [
      {
        head: T("Inside Marketing", "داخل التسويق"),
        cards: [
          C(`${ID}-copywriting`, "PenLine", "Posts, case studies and approval.", "منشورات وقصص نجاح واعتماد."),
          C(`${ID}-translation`, "Languages", "A message the team can forward.", "رسالة يعيد الفريق توجيهها."),
          C(`${ID}-relations`, "Users", "Pages, calendar, numbers and carousels.", "الصفحات والتقويم والأرقام والكاروسيل."),
          C(`${ID}-pickup`, "Inbox", "Do a work order given to you.", "نفّذ أمر عمل أُسند إليك."),
        ],
      },
      {
        head: T("Always true here", "ما يسري هنا دائماً"),
        items: [
          T("It starts from the calendar (topic, brand, day), then the draft: Arabic first, English mirrored.", "يبدأ من التقويم (الموضوع والعلامة واليوم)، ثم المسودة: بالعربية أولاً ثم الإنجليزية."),
          T("Nothing is published before a recorded human yes in the approval queue. Delivery goes only through publishing.", "لا يُنشر شيء قبل موافقة بشرية مسجّلة في طابور الاعتماد. والتسليم يمرّ عبر النشر وحده."),
          T("No real names, faces or data of students or parents.", "لا أسماء ولا وجوه ولا بيانات حقيقية للطلاب أو أولياء الأمور."),
          T("A feature is explained from the code and docs, with the file named. Nothing is invented: no feature, number or date.", "تُشرح الميزة من الشيفرة والوثائق مع ذكر الملف. ولا يُختلق شيء: لا ميزة ولا رقم ولا تاريخ."),
        ],
      },
      {
        head: T("Where it works", "أين يعمل"),
        items: [
          T("Repos: kun, hogwarts and mkan.", "المستودعات: kun وhogwarts وmkan."),
          T("Its data is its own: when Claude is unavailable, another agent may take over.", "بياناته ملكه: وحين لا يتوفر Claude قد يتولاه وكيل آخر."),
        ],
      },
    ],
  },
  {
    id: `${ID}-copywriting`,
    parent: ID,
    title: T("Copywriting", "كتابة المحتوى"),
    lead: T("Copywriting writes the words, Arabic first, and sends them for approval. Marketing opens on this part.", "كتابة المحتوى تكتب الكلام بالعربية أولاً وترسله للاعتماد. ويفتح التسويق على هذا الجزء."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-copywriting-write`, "PenLine", "A post for a brand and a channel.", "منشور لعلامة وقناة."),
          C(`${ID}-copywriting-feature`, "Sparkles", "A post about one product feature.", "منشور عن ميزة واحدة في المنتج."),
          C(`${ID}-copywriting-case`, "Award", "A school's story, for outreach.", "قصة مدرسة، للتواصل مع غيرها."),
          C(`${ID}-copywriting-approve`, "ClipboardCheck", "Bring waiting drafts to the queue.", "أحضر المسودات المنتظرة إلى الطابور."),
          C(`${ID}-copywriting-publish`, "Send", "Send the approved posts out.", "أرسل المنشورات المعتمدة."),
        ],
      },
    ],
  },
  ready(`${ID}-copywriting`, "write", T("Draft a post", "اكتب منشوراً"), T("For one post, on one channel, for one brand.", "لمنشور واحد، على قناة واحدة، لعلامة واحدة."), {
    flow: [
      S("start", "You give the topic, the brand and the channel", "تعطي الموضوع والعلامة والقناة"),
      S("step", "It reads the code and docs behind any claim", "يقرأ الشيفرة والوثائق خلف كل ادعاء"),
      S("step", "It writes the post in the shape of that channel", "يكتب المنشور بشكل تلك القناة"),
      S("step", "It writes the brief for the picture or video", "يكتب وصف الصورة أو الفيديو"),
      S("end", "A draft marked not approved, ready for the review queue", "مسودة معلّمة بأنها غير معتمدة، جاهزة لطابور المراجعة"),
    ],
    say: [T("“Draft a post”", "«اكتب منشوراً»"), T("“Write the caption”", "«اكتب الكابشن»")],
    needs: [
      T("The topic, in one line.", "الموضوع، في سطر واحد."),
      T("The brand: Balqalam, Mkan or Databayt. Balqalam if you do not choose.", "العلامة: Balqalam أو Mkan أو Databayt. وBalqalam إن لم تختر."),
      T("The channel: Facebook, Instagram, LinkedIn, TikTok or WhatsApp.", "القناة: Facebook أو Instagram أو LinkedIn أو TikTok أو WhatsApp."),
      T("The shape (post, carousel, reel or story) and the voice (calm, warm or precise), if you care.", "الشكل (منشور أو كاروسيل أو ريل أو ستوري) والنبرة (هادئة أو دافئة أو دقيقة)، إن أردت."),
    ],
    rules: [
      T("It drafts only. It does not pick topics, make media, approve or publish.", "يصوغ المسودة فقط. لا يختار موضوعاً ولا يصنع وسائط ولا يعتمد ولا ينشر."),
      T("Claims only from what the product does. It names the file it read.", "لا ادعاء إلا مما يفعله المنتج. ويذكر الملف الذي قرأه."),
      T("No real names, faces or data of students or parents. No invented number, price or date.", "لا أسماء ولا وجوه ولا بيانات حقيقية للطلاب أو أولياء الأمور. ولا رقم ولا سعر ولا تاريخ مختلَق."),
    ],
  }),
  ready(`${ID}-copywriting`, "feature", T("Post a feature", "منشور عن ميزة"), T("For a post that explains one thing the product does today.", "لمنشور يشرح أمراً واحداً يفعله المنتج اليوم."), {
    flow: [
      S("start", "You name the feature, the brand and the channel", "تسمّي الميزة والعلامة والقناة"),
      S("step", "It reads the feature's code and docs first", "يقرأ شيفرة الميزة ووثائقها أولاً"),
      S("ask", "Can it find the feature in the code or docs?", "هل يجد الميزة في الشيفرة أو الوثائق؟", undefined, undefined, [
        B("no", "لا", [S("step", "It leaves that claim out", "يترك ذلك الادعاء")]),
        B("yes", "نعم", [S("step", "It keeps the file name that backs the claim", "يحتفظ باسم الملف الذي يسند الادعاء")]),
      ]),
      S("step", "It writes the post for the person the feature helps", "يكتب المنشور لمن تفيده الميزة"),
      S("end", "A draft, with the files behind each claim", "مسودة، مع الملفات خلف كل ادعاء"),
    ],
    say: [T("“Post about a feature”", "«منشور عن ميزة»"), T("“Announce a feature”", "«أعلن عن ميزة»")],
    needs: [
      T("The feature, in a few words.", "الميزة، في كلمات قليلة."),
      T("The brand and the channel. Facebook if you do not choose.", "العلامة والقناة. وFacebook إن لم تختر."),
      T("The repo, hogwarts if you do not choose.", "المستودع، وهو hogwarts إن لم تختر."),
    ],
    rules: [
      T("Claims only from what the product does today. What it cannot find, it leaves out.", "لا ادعاء إلا مما يفعله المنتج اليوم. وما لا يجده يتركه."),
      T("The reader is the person the feature helps, not a developer, unless the brand is Databayt.", "القارئ هو من تفيده الميزة، لا مطوّر، ما لم تكن العلامة Databayt."),
      T("No real names, faces or data of students or parents. No invented number, price or date.", "لا أسماء ولا وجوه ولا بيانات حقيقية للطلاب أو أولياء الأمور. ولا رقم ولا سعر ولا تاريخ مختلَق."),
      T("It stops at a draft. Approval and publishing are separate steps.", "يتوقف عند المسودة. والاعتماد والنشر خطوتان منفصلتان."),
    ],
  }),
  ready(`${ID}-copywriting`, "case", T("Case study", "قصة نجاح"), T("For turning a paying school into a kit to reach schools we have never messaged.", "لتحويل مدرسة مشتركة إلى حزمة نصل بها إلى مدارس لم نراسلها."), {
    flow: [
      S("start", "You pick the paying school and the channel", "تختار المدرسة المشتركة والقناة"),
      S("step", "It takes the facts from memory and production data", "يأخذ الوقائع من الذاكرة وبيانات الإنتاج"),
      S("step", "It tells the story from the school's side", "يروي القصة من جهة المدرسة"),
      S("step", "It writes one message, one post and a 5-slide outline", "يكتب رسالة ومنشوراً ومخططاً من خمس شرائح"),
      S("end", "Drafts only: the school must approve the wording first", "مسودات فقط: على المدرسة أن توافق على الصياغة أولاً"),
    ],
    say: [T("“Case study”", "«قصة نجاح»"), T("“Success story”", "«دراسة حالة»")],
    needs: [
      T("The paying school the story is about.", "المدرسة المشتركة التي تدور حولها القصة."),
      T("The channel: WhatsApp, Facebook or LinkedIn. WhatsApp if you do not choose.", "القناة: WhatsApp أو Facebook أو LinkedIn. وWhatsApp إن لم تختر."),
    ],
    rules: [
      T("Only facts the school would confirm. No invented quote, number or result.", "وقائع تؤكدها المدرسة فقط. لا اقتباس ولا رقم ولا نتيجة مختلَقة."),
      T("The reader is a school owner or principal who has never heard of us. The call to action is a free one-month trial.", "القارئ مالك مدرسة أو مديرها لم يسمع بنا. والدعوة هي تجربة مجانية لشهر."),
      T("It uses the school-facing name Balqalam in the copy, never Hogwarts.", "يستخدم في النص اسم Balqalam الموجّه للمدارس، ولا يذكر Hogwarts."),
      T("No real names, faces or data of students or parents. Staff names only with consent on record.", "لا أسماء ولا وجوه ولا بيانات حقيقية للطلاب أو أولياء الأمور. وأسماء الموظفين بموافقتهم المسجّلة فقط."),
      T("Every piece stays marked draft until the owner records a yes.", "تبقى كل قطعة معلّمة مسودة حتى يسجّل المالك موافقته."),
    ],
  }),
  ready(`${ID}-copywriting`, "approve", T("Review the drafts", "راجع المسودات"), T("For the drafts that wait for a human yes.", "للمسودات التي تنتظر موافقة بشرية."), {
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
  ready(`${ID}-copywriting`, "publish", T("Publish approved", "انشر المعتمد"), T("For sending the approved drafts to their channels.", "لإرسال المسودات المعتمدة إلى قنواتها."), {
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
  {
    id: `${ID}-translation`,
    parent: ID,
    title: T("Translation", "الترجمة"),
    lead: T("Translation makes one message that every teammate forwards from their own WhatsApp.", "الترجمة تصنع رسالة واحدة يعيد كل زميل توجيهها من واتساب الخاص به."),
    blocks: [{ head: T("Ready requests", "طلبات جاهزة"), cards: [C(`${ID}-translation-kit`, "Share2", "One message and image to forward.", "رسالة وصورة واحدة لإعادة التوجيه.")] }],
  },
  ready(`${ID}-translation`, "kit", T("Team share kit", "حزمة مشاركة"), T("For a short message and an image brief that the team forwards, because our brand pages have few followers.", "لرسالة قصيرة ووصف صورة يعيد الفريق توجيههما، لأن صفحات علاماتنا قليلة المتابعين."), {
    flow: [
      S("start", "You say what the message is about", "تقول موضوع الرسالة"),
      S("step", "It names the one person a teammate would send it to", "يسمّي الشخص الذي سيرسلها إليه الزميل"),
      S("step", "It writes the message, Arabic first, English mirrored", "يكتب الرسالة بالعربية أولاً ثم الإنجليزية"),
      S("step", "It adds an image brief and one link with tracking", "يضيف وصف صورة ورابطاً واحداً للتتبع"),
      S("end", "A draft kit that waits for the owner's yes", "حزمة مسودة تنتظر موافقة المالك"),
    ],
    say: [T("“Share kit”", "«حزمة مشاركة»"), T("“A message for the team to forward”", "«رسالة للفريق ينشرها»")],
    needs: [
      T("What the message is about, in a few words.", "موضوع الرسالة، في كلمات قليلة."),
      T("The brand. Balqalam if you do not choose.", "العلامة. وBalqalam إن لم تختر."),
      T("The repo, hogwarts if you do not choose.", "المستودع، وهو hogwarts إن لم تختر."),
    ],
    rules: [
      T("It must pass the forward test: useful the same day even if the reader never buys, and it cannot be retold without the product.", "يجب أن يجتاز اختبار إعادة التوجيه: مفيد في اليوم نفسه حتى لو لم يشترِ القارئ، ولا يمكن روايته دون المنتج."),
      T("It starts from something useful, like a checklist or a message to copy, not from a feature.", "يبدأ من شيء مفيد، كقائمة تحقق أو رسالة تُنسخ، لا من ميزة."),
      T("Under 60 words, one link with tracking tags, one call to action.", "أقل من 60 كلمة، ورابط واحد بعلامات تتبع، ودعوة واحدة."),
      T("It never posts into a group we do not run. Each teammate decides where to forward.", "لا ينشر أبداً في مجموعة لا ندير نحن. وكل زميل يقرر أين يعيد التوجيه."),
      T("No real names, faces or data of students or parents. No invented number, price or date.", "لا أسماء ولا وجوه ولا بيانات حقيقية للطلاب أو أولياء الأمور. ولا رقم ولا سعر ولا تاريخ مختلَق."),
    ],
  }),
  {
    id: `${ID}-relations`,
    parent: ID,
    title: T("Public relations", "العلاقات العامة"),
    lead: T("Public relations connects the brand pages, plans the calendar and reads the numbers.", "العلاقات العامة تربط صفحات العلامات وتخطّط التقويم وتقرأ الأرقام."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-relations-connect`, "Link", "Connect or repair a brand's Page.", "اربط صفحة علامة أو أصلح ربطها."),
          C(`${ID}-relations-measure`, "ChartColumn", "How the latest posts did.", "كيف كان أداء آخر المنشورات."),
          C(`${ID}-relations-week`, "CalendarDays", "What to publish this week.", "ماذا ننشر هذا الأسبوع."),
          C(`${ID}-relations-run`, "Workflow", "One post, up to the approval gate.", "منشور واحد، حتى بوابة الاعتماد."),
          C(`${ID}-relations-carousel`, "GalleryHorizontal", "A multi-slide carousel for a brand.", "كاروسيل متعدد الشرائح لعلامة."),
        ],
      },
    ],
  },
  ready(`${ID}-relations`, "connect", T("Connect a Page", "اربط صفحة فيسبوك"), T("For a brand's Facebook Page that is new, or whose connection is broken.", "لصفحة فيسبوك جديدة لعلامة، أو انقطع ربطها."), {
    flow: [
      S("start", "You choose the brand", "تختار العلامة"),
      S("step", "It checks the Page, the token and the permissions", "يفحص الصفحة والتوكن والصلاحيات"),
      S("ask", "Does a person need to sign in or approve a dialog?", "هل على شخص تسجيل الدخول أو الموافقة على نافذة؟", undefined, undefined, [
        B("no", "لا", [S("step", "It repairs what it can", "يصلح ما يستطيع")]),
        B("yes", "نعم", [S("step", "It stops and tells you exactly what to do, then checks again", "يتوقف ويخبرك بما تفعله بالضبط، ثم يفحص ثانية")]),
      ]),
      S("end", "You get the state: connected, expired or missing a permission, and the date the token runs out", "تصلك الحالة: متصل أو منتهٍ أو ناقص صلاحية، وتاريخ انتهاء التوكن"),
    ],
    say: [T("“Connect a Facebook Page”", "«اربط صفحة فيسبوك»"), T("“Facebook token expired”", "«انتهى توكن فيسبوك»")],
    needs: [T("The brand: Balqalam, Mkan or Databayt. Balqalam if you do not choose.", "العلامة: Balqalam أو Mkan أو Databayt. وBalqalam إن لم تختر.")],
    rules: [
      T("It is connection work, not content.", "هو عمل ربط، لا محتوى."),
      T("A token or a key is never printed. They stay in the Keychain.", "لا يُطبع توكن ولا مفتاح أبداً. تبقى في Keychain."),
      T("It posts nothing to test the connection unless you say yes.", "لا ينشر شيئاً لاختبار الربط ما لم توافق."),
    ],
  }),
  ready(`${ID}-relations`, "measure", T("Post numbers", "أداء المنشورات"), T("For reading back how the latest posts did.", "لقراءة أداء آخر المنشورات."), {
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
  ready(`${ID}-relations`, "week", T("Week's calendar", "تقويم الأسبوع"), T("For planning what a brand publishes this week. You get a plan, and nothing is written or published.", "لتخطيط ما تنشره علامة هذا الأسبوع. تصلك خطة، ولا يُكتب شيء ولا يُنشر."), {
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
  ready(`${ID}-relations`, "run", T("Post, end to end", "منشور كامل"), T("For taking one post all the way to the approval gate.", "لأخذ منشور واحد كله حتى بوابة الاعتماد."), {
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
  ready(`${ID}-relations`, "carousel", T("Carousel", "كاروسيل"), T("For a multi-slide post that explains one thing.", "لمنشور متعدد الشرائح يشرح أمراً واحداً."), {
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
  ready(ID, "pickup", T("My work order", "أمر عملي"), T("For a marketing work order on GitHub that is assigned to you.", "لأمر عمل تسويقي على GitHub أُسند إليك."), {
    flow: [
      S("start", "You give the link of the order", "تعطي رابط الأمر"),
      S("step", "It reads the order and claims it", "يقرأ الأمر ويستلمه"),
      S("step", "It does the work and logs the result", "ينجز العمل ويسجّل النتيجة"),
      S("end", "It replies on the issue: what is done, where it stands, what is left", "يرد على القضية: ما تم وأين وصل وما بقي"),
    ],
    say: [T("“Start my work order”", "«ابدأ طلب العمل»"), T("“My task”", "«مهمتي»")],
    needs: [T("The link of the issue.", "رابط القضية.")],
    rules: [
      T("It does only what the order says. If it is blocked, it says so on the issue.", "ينفّذ ما يقوله الأمر فقط. وإن تعذّر العمل يقول ذلك على القضية."),
      T("No names, numbers or personal data on the issue.", "لا أسماء ولا أرقام ولا بيانات شخصية على القضية."),
      T("Anything addressed to a person is a draft that waits for the owner's yes.", "كل ما يُوجَّه إلى شخص مسودة تنتظر موافقة المالك."),
    ],
  }),
]
