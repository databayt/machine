// docs/stations/department/marketing-content — the Content part of the Marketing folder: its card and its ready requests.
// Written from kun/departments/marketing/pack.json (subs.content) and its formulas.
import type { Page } from "../../config.ts"
import { B, C, part, ready, S, T } from "../helpers.ts"

const ID = "order-department-marketing"
const P = `${ID}-content`

export const MARKETING_CONTENT: Page[] = [
  {
    id: P,
    parent: ID,
    title: T("Content", "المحتوى"),
    lead: T(
      "Content writes the words of every post, Arabic first with the English mirrored, so the owner can approve them as written. It hands the draft and its media brief to Social.",
      "المحتوى يكتب كلام كل منشور، بالعربية أولاً وتعكسه الإنجليزية، ليعتمده المالك كما كُتب. ويسلّم المسودة ووصف وسائطها إلى السوشيال ميديا.",
    ),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${P}-write`, "PenLine", "A post for a brand and a channel.", "منشور لعلامة وقناة."),
          C(`${P}-feature`, "Sparkles", "A post about one product feature.", "منشور عن ميزة واحدة في المنتج."),
          C(`${P}-review`, "ChartColumn", "How many drafts passed first time, and how many wait.", "كم مسودة اعتُمدت من أول مرة، وكم تنتظر."),
        ],
      },
      ...part({
        owns: [
          T("The copy and the media brief of every post.", "نص كل منشور ووصف وسائطه."),
          T("The copy rules and the craft gate that checks them.", "قواعد الصياغة وبوابة الصنعة التي تفحصها."),
          T("The draft drain that answers the waiting asks.", "تفريغ المسودات الذي يجيب الطلبات المنتظرة."),
        ],
        not: [
          T("Choosing the topic and the day, approving and publishing are Social's.", "اختيار الموضوع واليوم، والاعتماد والنشر، للسوشيال ميديا."),
          T("The brand's voice, kit and accounts are Brand's.", "نبرة العلامة وهويتها وحساباتها للهوية."),
        ],
        numbers: [
          T("The result: drafts approved first time, as written.", "النتيجة: المسودات المعتمدة من أول مرة، كما كُتبت."),
          T("The lead: drafts waiting for a yes.", "المؤشر السابق: المسودات التي تنتظر الموافقة."),
        ],
        runs: [
          T("Every day: the waiting draft asks are answered (the Write waiting drafts job).", "كل يوم: تُجاب طلبات المسودات المنتظرة (مهمة كتابة المسودات المنتظرة)."),
          T("Every Friday: the content line of the marketing review.", "كل جمعة: سطر المحتوى في مراجعة التسويق."),
        ],
        menu: [
          T("Drafts: the drafts that wait, with their copy and media brief.", "المسودات: المسودات المنتظرة، بنصها ووصف وسائطها."),
          T("New: start a post, picking the brand, channel, format and voice.", "جديد: ابدأ منشوراً، باختيار العلامة والقناة والشكل والنبرة."),
          T("Jobs: Write waiting drafts, with a button to run it now.", "المهام: كتابة المسودات المنتظرة، مع زر لتشغيلها الآن."),
        ],
      }),
      {
        head: T("Gates", "البوابات"),
        items: [
          T("Every draft stays marked DRAFT until the owner approves it in the queue.", "تبقى كل مسودة معلّمة «مسودة» حتى يعتمدها المالك في الطابور."),
          T("A claim with no source in the code or the docs is cut.", "يُحذف كل ادعاء لا مصدر له في الشيفرة أو الوثائق."),
        ],
      },
    ],
  },
  ready(P, "write", T("Draft a post", "اكتب منشوراً"), T("For one post, on one channel, for one brand.", "لمنشور واحد، على قناة واحدة، لعلامة واحدة."), {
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
      T("The channel: Facebook, Instagram, LinkedIn, TikTok, WhatsApp, X or Snapchat. Facebook if you do not choose.", "القناة: Facebook أو Instagram أو LinkedIn أو TikTok أو WhatsApp أو X أو Snapchat. وFacebook إن لم تختر."),
      T("The shape, if you care: text only, text and image, text and images, text and video, image only, video only, carousel, story or reel.", "الشكل، إن أردت: نص فقط أو نص وصورة أو نص وصور أو نص وفيديو أو صورة فقط أو فيديو فقط أو كاروسيل أو ستوري أو ريل."),
      T("The voice: calm, warm or precise. Calm if you do not choose.", "النبرة: هادئة أو دافئة أو دقيقة. وهادئة إن لم تختر."),
    ],
    rules: [
      T("It drafts only. It does not pick topics, make media, approve or publish.", "يصوغ المسودة فقط. لا يختار موضوعاً ولا يصنع وسائط ولا يعتمد ولا ينشر."),
      T("Claims only from what the product does. It names the file it read.", "لا ادعاء إلا مما يفعله المنتج. ويذكر الملف الذي قرأه."),
      T("No real names, faces or data of students or parents. No invented number, price or date.", "لا أسماء ولا وجوه ولا بيانات حقيقية للطلاب أو أولياء الأمور. ولا رقم ولا سعر ولا تاريخ مختلَق."),
    ],
  }),
  ready(P, "feature", T("Post a feature", "منشور عن ميزة"), T("For a post that explains one thing the product does today.", "لمنشور يشرح أمراً واحداً يفعله المنتج اليوم."), {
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
      T("The brand and the channel. Balqalam on Facebook if you do not choose.", "العلامة والقناة. وBalqalam على Facebook إن لم تختر."),
      T("The repo, hogwarts if you do not choose.", "المستودع، وهو hogwarts إن لم تختر."),
    ],
    rules: [
      T("Claims only from what the product does today. What it cannot find, it leaves out.", "لا ادعاء إلا مما يفعله المنتج اليوم. وما لا يجده يتركه."),
      T("The reader is the person the feature helps, not a developer, unless the brand is Databayt.", "القارئ هو من تفيده الميزة، لا مطوّر، ما لم تكن العلامة Databayt."),
      T("No real names, faces or data of students or parents. No invented number, price or date.", "لا أسماء ولا وجوه ولا بيانات حقيقية للطلاب أو أولياء الأمور. ولا رقم ولا سعر ولا تاريخ مختلَق."),
      T("It stops at a draft. Approval and publishing are separate steps.", "يتوقف عند المسودة. والاعتماد والنشر خطوتان منفصلتان."),
    ],
  }),
  ready(P, "review", T("Draft quality", "جودة المسودات"), T("For the content line of the Friday review: how many drafts were approved first time, and how many still wait.", "لسطر المحتوى في مراجعة الجمعة: كم مسودة اعتُمدت من أول مرة، وكم ما زالت تنتظر."), {
    flow: [
      S("start", "You ask, or Friday's review asks", "تسأل أنت، أو تسأل مراجعة الجمعة"),
      S("step", "It counts the drafts decided this week from the draft queue", "يعدّ المسودات التي حُسمت هذا الأسبوع من طابور المسودات"),
      S("ask", "Were at least five drafts decided?", "هل حُسمت خمس مسودات على الأقل؟", undefined, undefined, [
        B("no", "لا", [S("step", "It writes “too few to judge”", "يكتب «أقل من أن يُحكم عليها»")]),
        B("yes", "نعم", [S("step", "It gives the first-time rate beside last week's", "يعطي نسبة الاعتماد من أول مرة بجانب نسبة الأسبوع الماضي")]),
      ]),
      S("step", "It counts the drafts waiting per brand, and the age of the oldest", "يعدّ المسودات المنتظرة لكل علامة، وعمر أقدمها"),
      S("end", "Two numbers, and the one habit in the copy that most often costs a yes", "رقمان، والعادة الواحدة في الصياغة التي تكلّف الموافقة أكثر من غيرها"),
    ],
    say: [T("“How good were the drafts?”", "«ما جودة المسودات؟»"), T("“Drafts approved first time”", "«المسودات المعتمدة من أول مرة»")],
    needs: [T("Nothing. It reads this week from the queue.", "لا شيء. يقرأ هذا الأسبوع من الطابور.")],
    rules: [
      T("Read only: it writes no copy, approves nothing and dismisses nothing.", "قراءة فقط: لا يكتب نصاً ولا يعتمد شيئاً ولا يرفض شيئاً."),
      T("Every number comes from the queue rows, with the window it counted.", "كل رقم من صفوف الطابور، مع الفترة التي عدّها."),
      T("It counts drafts and never names who asked or approved.", "يعدّ المسودات ولا يسمّي من طلب أو اعتمد."),
    ],
  }),
]
