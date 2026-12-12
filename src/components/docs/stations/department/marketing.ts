// docs/stations/department/marketing — the Marketing folder: its four parts, what it answers for, and the order pickup.
// Written from kun/departments/marketing/pack.json (its card and constraints) and its formulas.
import type { Page } from "../../config.ts"
import { C, ready, S, T } from "../helpers.ts"
import { MARKETING_BRAND } from "./marketing-brand.ts"
import { MARKETING_CAMPAIGNS } from "./marketing-campaigns.ts"
import { MARKETING_CONTENT } from "./marketing-content.ts"
import { MARKETING_SOCIAL } from "./marketing-social.ts"

const ID = "order-department-marketing"

export const MARKETING: Page[] = [
  {
    id: ID,
    parent: "order-department",
    title: T("Marketing", "التسويق"),
    lead: T(
      "Marketing keeps the brands seen every week, so that being seen brings messages. It plans the calendar, drafts Arabic-first posts, builds carousels, takes each post to a yes, publishes it and reads the numbers back.",
      "التسويق يُبقي العلامات مرئية كل أسبوع، ليجلب الظهور الرسائل. يخطّط التقويم، ويصوغ منشورات تبدأ بالعربية، ويبني الكاروسيل، ويأخذ كل منشور إلى الموافقة، وينشره ويقرأ أرقامه.",
    ),
    blocks: [
      {
        head: T("Inside Marketing", "داخل التسويق"),
        cards: [
          C(`${ID}-social`, "Share2", "The post queue: calendar, review, publishing, ads and numbers.", "طابور المنشورات: التقويم والمراجعة والنشر والإعلانات والأرقام."),
          C(`${ID}-content`, "PenLine", "Arabic-first copy, English mirrored.", "نص يبدأ بالعربية، وتعكسه الإنجليزية."),
          C(`${ID}-brand`, "Palette", "The brand kit, voice and accounts on every platform.", "هوية العلامة ونبرتها وحساباتها على كل منصة."),
          C(`${ID}-campaigns`, "Megaphone", "Share kits, case studies and press notes.", "حزم المشاركة وقصص النجاح والإعلانات الصحفية."),
          C(`${ID}-pickup`, "Inbox", "Do a work order given to you.", "نفّذ أمر عمل أُسند إليك."),
        ],
      },
      {
        head: T("What it answers for", "ما يُسأل عنه"),
        items: [
          T("Each week's posts per brand, with at least three weeks of approved posts in stock.", "منشورات كل أسبوع لكل علامة، مع مخزون لا يقل عن ثلاثة أسابيع من المنشورات المعتمدة."),
          T("Arabic-first drafts with the English mirrored, each taken to the owner's yes.", "مسودات تبدأ بالعربية وتعكسها الإنجليزية، تُؤخذ كل منها إلى موافقة المالك."),
          T("Publishing the approved posts, and reading their numbers back.", "نشر المنشورات المعتمدة، وقراءة أرقامها."),
          T("Every brand's accounts and Page tokens, kept wired.", "حسابات كل علامة وتوكنات صفحاتها، موصولة دائماً."),
          T("Share kits, case studies and press notes, one push at a time.", "حزم المشاركة وقصص النجاح والإعلانات الصحفية، دفعة واحدة في كل مرة."),
        ],
      },
      {
        head: T("Its number", "رقمه"),
        items: [
          T("The result: messages and leads that trace back to marketing.", "النتيجة: الرسائل والعملاء المحتملون الذين يعودون إلى التسويق."),
          T("Read ahead by: posts published this week across the brands.", "ويُقرأ مسبقاً من: المنشورات المنشورة هذا الأسبوع عبر العلامات."),
          T("Every Friday the marketing review gives each part's two numbers and names the brand that went quiet.", "كل جمعة تعطي مراجعة التسويق رقمَي كل جزء، وتسمّي العلامة التي صمتت."),
        ],
      },
      {
        head: T("Always true here", "ما يسري هنا دائماً"),
        items: [
          T("It starts from the calendar (topic, brand, day), then the draft: Arabic first, English mirrored.", "يبدأ من التقويم (الموضوع والعلامة واليوم)، ثم المسودة: بالعربية أولاً ثم الإنجليزية."),
          T("Today a post goes out only after the owner says yes in the Kun app's queue, and only through publishing.", "اليوم لا يخرج منشور إلا بعد أن يقول المالك نعم في طابور تطبيق Kun، ولا يخرج إلا عبر النشر."),
          T("The craft gate and media-qa are to approve in the owner's place (kun#376). Until they are built, the yes stays with a person.", "وقد تقرر أن تعتمد بوابة الصنعة وmedia-qa مكان المالك (kun#376). وحتى تُبنيا تبقى الموافقة لشخص."),
          T("A case study needs the school's own yes on its wording as well as the owner's.", "قصة النجاح تحتاج موافقة المدرسة نفسها على صياغتها، إلى جانب موافقة المالك."),
          T("A CAPTCHA, a phone code or a selfie check goes to a person.", "اختبار CAPTCHA أو رمز الهاتف أو التحقق بصورة شخصية يذهب إلى شخص."),
          T("No real names, faces or data of students or parents.", "لا أسماء ولا وجوه ولا بيانات حقيقية للطلاب أو أولياء الأمور."),
          T("A feature is explained from the code and docs, with the file named. Nothing is invented: no feature, number or date.", "تُشرح الميزة من الشيفرة والوثائق مع ذكر الملف. ولا يُختلق شيء: لا ميزة ولا رقم ولا تاريخ."),
        ],
      },
      {
        head: T("Not here", "ليس هنا"),
        items: [
          T("A film or a reel is made by Video, a picture or a designed still by Image. Marketing asks for them and publishes them.", "الفيلم أو الريل يصنعه الفيديو، والصورة أو التصميم يصنعه قسم الصور. والتسويق يطلبهما وينشرهما."),
          T("A lead who replies to a post goes to Sales chat.", "من يرد على منشور من العملاء المحتملين يذهب إلى محادثات المبيعات."),
          T("Planning the company's week is not marketing's: it plans the content week only.", "تخطيط أسبوع الشركة ليس للتسويق: هو يخطّط أسبوع المحتوى فقط."),
        ],
      },
      {
        head: T("Where it works", "أين يعمل"),
        items: [
          T("Repos: kun, hogwarts and mkan.", "المستودعات: kun وhogwarts وmkan."),
          T("Its data is its own: when Claude is unavailable, another agent may take over.", "بياناته ملكه: وحين لا يتوفر Claude قد يتولاه وكيل آخر."),
          T("Before anything goes out, media-qa checks the picture or the video.", "قبل أن يخرج أي شيء، يفحص media-qa الصورة أو الفيديو."),
        ],
      },
    ],
  },
  ...MARKETING_SOCIAL,
  ...MARKETING_CONTENT,
  ...MARKETING_BRAND,
  ...MARKETING_CAMPAIGNS,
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
