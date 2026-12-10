// docs/stations/department/marketing — the Marketing folder: its six parts and their ready requests.
// Written from kun/departments/marketing/pack.json and its formulas.
import type { Page } from "../../config.ts"
import { B, C, ready, S, T } from "../helpers.ts"
import { MARKETING_SOCIAL } from "./marketing-social.ts"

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
          C(`${ID}-social`, "Share2", "The post queue: calendar, review and publishing.", "طابور المنشورات: التقويم والمراجعة والنشر."),
          C(`${ID}-content`, "PenLine", "Arabic-first copy, English mirrored.", "نص يبدأ بالعربية، وتعكسه الإنجليزية."),
          C(`${ID}-brand`, "Palette", "The brand kit, voice and accounts on every platform.", "هوية العلامة ونبرتها وحساباتها على كل منصة."),
          C(`${ID}-campaigns`, "Megaphone", "Share kits and case studies.", "حزم المشاركة وقصص النجاح."),
          C(`${ID}-analytics`, "ChartColumn", "How the latest posts did.", "كيف كان أداء آخر المنشورات."),
          C(`${ID}-relations`, "Users", "Press and partner announcements.", "إعلانات للصحافة والشركاء."),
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
  ...MARKETING_SOCIAL,
  {
    id: `${ID}-content`,
    parent: ID,
    title: T("Content", "المحتوى"),
    lead: T("Content writes the words, Arabic first with the English mirrored, and sends them for approval.", "المحتوى يكتب الكلام بالعربية أولاً وتعكسه الإنجليزية، ويرسله للاعتماد."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-content-write`, "PenLine", "A post for a brand and a channel.", "منشور لعلامة وقناة."),
          C(`${ID}-content-feature`, "Sparkles", "A post about one product feature.", "منشور عن ميزة واحدة في المنتج."),
        ],
      },
    ],
  },
  ready(`${ID}-content`, "write", T("Draft a post", "اكتب منشوراً"), T("For one post, on one channel, for one brand.", "لمنشور واحد، على قناة واحدة، لعلامة واحدة."), {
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
      T("The channel: Facebook, Instagram, LinkedIn, TikTok, WhatsApp, X or Snapchat.", "القناة: Facebook أو Instagram أو LinkedIn أو TikTok أو WhatsApp أو X أو Snapchat."),
      T("The shape (text only, text and image, text and images, text and video, image only, video only, carousel, story or reel) and the voice (calm, warm or precise), if you care.", "الشكل (نص فقط أو نص وصورة أو نص وصور أو نص وفيديو أو صورة فقط أو فيديو فقط أو كاروسيل أو ستوري أو ريل) والنبرة (هادئة أو دافئة أو دقيقة)، إن أردت."),
    ],
    rules: [
      T("It drafts only. It does not pick topics, make media, approve or publish.", "يصوغ المسودة فقط. لا يختار موضوعاً ولا يصنع وسائط ولا يعتمد ولا ينشر."),
      T("Claims only from what the product does. It names the file it read.", "لا ادعاء إلا مما يفعله المنتج. ويذكر الملف الذي قرأه."),
      T("No real names, faces or data of students or parents. No invented number, price or date.", "لا أسماء ولا وجوه ولا بيانات حقيقية للطلاب أو أولياء الأمور. ولا رقم ولا سعر ولا تاريخ مختلَق."),
    ],
  }),
  ready(`${ID}-content`, "feature", T("Post a feature", "منشور عن ميزة"), T("For a post that explains one thing the product does today.", "لمنشور يشرح أمراً واحداً يفعله المنتج اليوم."), {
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
  {
    id: `${ID}-brand`,
    parent: ID,
    title: T("Brand", "الهوية"),
    lead: T("Brand keeps each brand's kit, voice and accounts: its profile on every platform, and the connection of its Page.", "الهوية تحفظ لكل علامة أدواتها ونبرتها وحساباتها: ملفها على كل منصة، وربط صفحتها."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-brand-connect`, "Link", "Connect or repair a brand's Page.", "اربط صفحة علامة أو أصلح ربطها."),
          C(`${ID}-brand-account`, "Globe", "Create or repair a brand's account on one platform.", "أنشئ حساب علامة على منصة، أو أصلحه."),
        ],
      },
    ],
  },
  ready(`${ID}-brand`, "connect", T("Connect a Page", "اربط صفحة فيسبوك"), T("For a brand's Facebook Page that is new, or whose connection is broken.", "لصفحة فيسبوك جديدة لعلامة، أو انقطع ربطها."), {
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
  ready(`${ID}-brand`, "account", T("Brand account", "حساب العلامة"), T("For creating or repairing a brand's account on one platform.", "لإنشاء حساب علامة على منصة واحدة أو إصلاحه."), {
    flow: [
      S("start", "You choose the brand and the platform", "تختار العلامة والمنصة"),
      S("step", "It checks whether the account exists and is in the brand's voice", "يفحص هل الحساب موجود وبنبرة العلامة"),
      S("ask", "Does a person need to solve a CAPTCHA or enter a code?", "هل على شخص حل اختبار CAPTCHA أو إدخال رمز؟", undefined, undefined, [
        B("no", "لا", [S("step", "It creates or repairs the account and fills the profile from the brand kit", "ينشئ الحساب أو يصلحه ويملأ الملف من هوية العلامة")]),
        B("yes", "نعم", [S("step", "It stops and tells you exactly what to do, then checks again", "يتوقف ويخبرك بما تفعله بالضبط، ثم يفحص ثانية")]),
      ]),
      S("end", "You get the state of the account on that platform", "تصلك حالة الحساب على تلك المنصة"),
    ],
    say: [T("“Create the brand's account”", "«أنشئ حساب العلامة»"), T("“Fix the brand profile”", "«أصلح ملف العلامة»")],
    needs: [
      T("The brand: Balqalam, Mkan or Databayt. Balqalam if you do not choose.", "العلامة: Balqalam أو Mkan أو Databayt. وBalqalam إن لم تختر."),
      T("The platform, one at a time.", "المنصة، واحدة في كل مرة."),
    ],
    rules: [
      T("One platform per brand per day.", "منصة واحدة لكل علامة في اليوم."),
      T("A CAPTCHA or a code goes to a person. It is never worked around.", "الـCAPTCHA والرمز يذهبان إلى شخص. ولا يُلتفّ عليهما."),
      T("A password or a key is never printed. They stay in the Keychain.", "لا تُطبع كلمة مرور ولا مفتاح أبداً. تبقى في Keychain."),
    ],
  }),
  {
    id: `${ID}-campaigns`,
    parent: ID,
    title: T("Campaigns", "الحملات"),
    lead: T("Campaigns turn one idea into a push: a message the team forwards, a school's story for outreach, and a social run as a campaign.", "الحملات تحوّل فكرة واحدة إلى دفعة: رسالة يعيد الفريق توجيهها، وقصة مدرسة للتواصل، ومنشوراً كاملاً كحملة."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-campaigns-kit`, "Share2", "One message and image to forward.", "رسالة وصورة واحدة لإعادة التوجيه."),
          C(`${ID}-campaigns-case`, "Award", "A school's story, for outreach.", "قصة مدرسة، للتواصل مع غيرها."),
        ],
      },
    ],
  },
  ready(`${ID}-campaigns`, "kit", T("Team share kit", "حزمة مشاركة"), T("For a short message and an image brief that the team forwards, because our brand pages have few followers.", "لرسالة قصيرة ووصف صورة يعيد الفريق توجيههما، لأن صفحات علاماتنا قليلة المتابعين."), {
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
  ready(`${ID}-campaigns`, "case", T("Case study", "قصة نجاح"), T("For turning a paying school into a kit to reach schools we have never messaged.", "لتحويل مدرسة مشتركة إلى حزمة نصل بها إلى مدارس لم نراسلها."), {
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
  {
    id: `${ID}-analytics`,
    parent: ID,
    title: T("Analytics", "التحليلات"),
    lead: T("Analytics reads the numbers back: reach, engagement and visits for the latest posts.", "التحليلات تقرأ الأرقام: الوصول والتفاعل والزيارات لآخر المنشورات."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-analytics-measure`, "ChartColumn", "How the latest posts did.", "كيف كان أداء آخر المنشورات."),
        ],
      },
    ],
  },
  ready(`${ID}-analytics`, "measure", T("Post numbers", "أداء المنشورات"), T("For reading back how the latest posts did.", "لقراءة أداء آخر المنشورات."), {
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
  {
    id: `${ID}-relations`,
    parent: ID,
    title: T("Public relations", "العلاقات العامة"),
    lead: T("Public relations writes what goes to the press, partners and the community.", "العلاقات العامة تكتب ما يُوجَّه إلى الصحافة والشركاء والمجتمع."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-relations-note`, "Mail", "A press or partner announcement.", "إعلان للصحافة أو للشركاء."),
        ],
      },
    ],
  },
  ready(`${ID}-relations`, "note", T("Press or partner note", "إعلان للصحافة أو الشركاء"), T("For one announcement to the press, a partner or the community.", "لإعلان واحد إلى الصحافة أو شريك أو المجتمع."), {
    flow: [
      S("start", "You say what is announced and to whom", "تقول ما يُعلَن ولمن"),
      S("step", "It checks every claim against the code, docs or records", "يتحقق من كل ادعاء من الشيفرة أو الوثائق أو السجلات"),
      S("step", "It writes the note, Arabic first, English mirrored", "يكتب الإعلان بالعربية أولاً ثم الإنجليزية"),
      S("end", "A draft that waits for approval before it goes out", "مسودة تنتظر الاعتماد قبل أن تخرج"),
    ],
    say: [T("“A press note”", "«إعلان صحفي»"), T("“Announce to our partners”", "«أعلن لشركائنا»")],
    needs: [
      T("What is announced, in a few words.", "ما يُعلَن، في كلمات قليلة."),
      T("Who it is for: the press, a partner or the community.", "لمن هو: الصحافة أو شريك أو المجتمع."),
    ],
    rules: [
      T("It drafts only. Nothing goes out before a recorded human yes.", "يصوغ المسودة فقط. ولا يخرج شيء قبل موافقة بشرية مسجّلة."),
      T("Nothing is invented: no feature, number, quote or date.", "لا يُختلق شيء: لا ميزة ولا رقم ولا اقتباس ولا تاريخ."),
      T("No real names, faces or data of students or parents.", "لا أسماء ولا وجوه ولا بيانات حقيقية للطلاب أو أولياء الأمور."),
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
