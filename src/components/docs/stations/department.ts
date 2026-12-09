// docs/department — a station of the orderchain: the eight departments, each a folder with a folder per part inside it
// (stations/department/<name>.ts). Written from kun/departments, pack/mod.rs and chat/mod.rs.
import type { Page } from "../config.ts"
import { BUSINESS } from "./department/business.ts"
import { IMAGE } from "./department/image.ts"
import { MARKETING } from "./department/marketing.ts"
import { RND } from "./department/rnd.ts"
import { SALES } from "./department/sales.ts"
import { SUPPORT } from "./department/support.ts"
import { TECH } from "./department/tech.ts"
import { VIDEO } from "./department/video.ts"
import { B, C, R, S, T } from "./helpers.ts"

const D = "order-department"

const DEPARTMENT_PAGE: Page = {
  id: D,
  parent: "order",
  title: T("Department", "القسم"),
  lead: T(
    "A department does the work. There are eight, and each one has its own parts, its own ready requests and its own rules.",
    "القسم ينجز العمل. وهي ثمانية أقسام، لكل منها أجزاؤه وطلباته الجاهزة وقواعده.",
  ),
  blocks: [
    {
      head: T("The eight departments", "الأقسام الثمانية"),
      cards: [
        C(`${D}-tech`, "CodeXml", "Builds, ships and watches the products.", "تبني المنتجات وتنشرها وتراقبها."),
        C(`${D}-business`, "Briefcase", "Sets the week and makes the decisions.", "تحدد أسبوع العمل وتتخذ القرارات."),
        C(`${D}-sales`, "HandCoins", "Finds customers and closes deals.", "تجد العملاء وتغلق الصفقات."),
        C(`${D}-marketing`, "Megaphone", "Writes, publishes and measures posts.", "يكتب المنشورات وينشرها ويقيسها."),
        C(`${D}-video`, "Clapperboard", "Makes films, reels and demos.", "ينتج الأفلام والمقاطع والعروض."),
        C(`${D}-image`, "Image", "Makes pictures and screenshots.", "ينتج الصور ولقطات الشاشة."),
        C(`${D}-support`, "LifeBuoy", "Helps the schools and handles incidents.", "يساعد المدارس ويعالج الحوادث."),
        C(`${D}-rnd`, "FlaskConical", "Researches, and improves the engine.", "يبحث ويحسّن المحرك."),
      ],
    },
    {
      head: T("From a request to the work", "من الطلب إلى العمل"),
      flow: [
        S("start", "The finished request arrives from the prompt station", "يصل الطلب الجاهز من محطة الطلب"),
        S("step", "The app reads whether the work is private", "يقرأ التطبيق هل العمل خاص", "pack/formulas.rs data_class"),
        S("ask", "Which route?", "أي مسار؟", "pack/routes.rs route_flags_for", undefined, [
          B("quick", "سريع", [S("step", "Sonnet 5.5 answers, without the lead", "يجيب Sonnet 5.5 من دون القائد")]),
          B("plan or do", "خطة أو تنفيذ", [S("step", "The department's lead works on Opus 5.5", "يعمل قائد القسم على Opus 5.5")]),
        ]),
        S("step", "It works in the repo you chose, by the department's rules", "يعمل في المستودع الذي اخترته، وفق قواعد القسم"),
        S("end", "The answer streams back into the chat", "تعود الإجابة تباعاً إلى المحادثة"),
      ],
    },
    {
      head: T("Private or own", "خاص أو ملك"),
      items: [
        T("Private: tech, sales, support and business. The work runs only on Claude with your own sign-in.", "خاص: التقنية والمبيعات والدعم والأعمال. يعمل فقط على Claude بتسجيل دخولك أنت."),
        T("Own: marketing, video, image and R&D. When Claude is unavailable, another agent may take over.", "ملك: التسويق والفيديو والصور والبحث والتطوير. وحين لا يتوفر Claude قد يتولاه وكيل آخر."),
        T("A private chat is never split into a plan, because a plan opens issues, mostly in public repos.", "لا تُقسَّم المحادثة الخاصة إلى خطة أبداً، لأن الخطة تفتح قضايا، معظمها في مستودعات عامة."),
      ],
    },
    {
      head: T("What a department holds", "ما يحمله القسم"),
      items: [
        T("Its words, so the gate can find it.", "كلماته، لتجده البوابة."),
        T("Its parts, each with its own words and requests. A part is not an agent of its own.", "أجزاؤه، ولكل منها كلماته وطلباته. والجزء ليس وكيلاً مستقلاً."),
        T("Its ready requests, its rules and its lead agent.", "طلباته الجاهزة وقواعده ووكيله القائد."),
        T("The skills, agents, folders and repos it works with.", "المهارات والوكلاء والمجلدات والمستودعات التي يعمل بها."),
      ],
    },
    {
      head: T("From the other doors", "من الأبواب الأخرى"),
      items: [
        T("A step of a plan, or an issue in the queue, runs on the model of its lane. Building uses Sonnet 5.5. It follows the department's rules, but does not run as the lead.", "خطوة الخطة أو قضية الطابور تعمل على نموذج مسارها. والبناء يستخدم Sonnet 5.5. وتتبع قواعد القسم، لكنها لا تعمل بصفة القائد."),
        T("The terminal and Hermes use the session that is open. The department is only a hint there.", "الطرفية وHermes يستخدمان الجلسة المفتوحة. والقسم هناك مجرد تلميح."),
      ],
    },
    {
      head: T("Not finished yet", "ما لم يكتمل بعد"),
      track: [R("A step of a plan runs as the department's lead. The cost has to be measured first", "تعمل خطوة الخطة بصفة قائد القسم. ويجب قياس التكلفة أولاً", "kun#271", "planned")],
    },
  ],
}

export const DEPARTMENT: Page[] = [DEPARTMENT_PAGE, ...TECH, ...BUSINESS, ...SALES, ...MARKETING, ...VIDEO, ...IMAGE, ...SUPPORT, ...RND]
