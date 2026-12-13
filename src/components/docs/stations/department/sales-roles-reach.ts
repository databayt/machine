// docs/stations/department/sales-roles-reach: the roles that bring attention, people and the odd chance — press, talent, scout.
import type { Page } from "../../config.ts"
import { T } from "../helpers.ts"
import { role } from "./sales-role.ts"

export const ROLES_REACH: Page[] = [
  role({
    id: "press",
    title: T("Press and stage", "الإعلام والمنصّات"),
    lead: T("Press and stage gets Databayt seen: a story told by someone else, a talk, an award, a case study.", "الإعلام والمنصّات يجعل Databayt مرئية: قصة يرويها غيرنا، أو محاضرة، أو جائزة، أو دراسة حالة."),
    start: ["A call for speakers, an award or a story angle appears", "تظهر دعوة متحدثين أو جائزة أو زاوية لقصة"],
    find: ["It reads conference calls, award pages and beats", "يقرأ دعوات المؤتمرات وصفحات الجوائز ومجالات الصحفيين"],
    board: ["A card on the press board", "بطاقة على لوحة الإعلام"],
    write: ["It writes the pitch, the abstract or the entry", "يكتب العرض أو الملخص أو المشاركة"],
    send: ["Sent to the editor, the organiser or the form", "يُرسل إلى المحرر أو المنظم أو النموذج"],
    end: ["You hear of an interview, a slot or a shortlist", "يصلك خبر مقابلة أو موعد أو قائمة قصيرة"],
    whom: [
      T("Journalists on education and technology", "صحفيو التعليم والتقنية"),
      T("Podcasts", "البودكاست"),
      T("Conference speaking calls", "دعوات التحدث في المؤتمرات"),
      T("Awards and competitions", "الجوائز والمسابقات"),
      T("Newsletters", "النشرات البريدية"),
      T("Vendor case studies of how we use their platform", "دراسات الحالة لدى المزودين عن استخدامنا لمنصاتهم"),
      T("Communities and meetups", "المجتمعات واللقاءات"),
    ],
    where: [
      T("Speaker-call and award calendars", "تقاويم دعوات المتحدثين والجوائز"),
      T("What each journalist has written lately", "ما كتبه كل صحفي مؤخراً"),
      T("Vendor customer-story pages", "صفحات قصص العملاء لدى المزودين"),
    ],
    writes: [
      T("A short pitch with one story", "عرض قصير بقصة واحدة"),
      T("A talk abstract", "ملخص محاضرة"),
      T("An award entry", "مشاركة في جائزة"),
    ],
    rules: [
      T("A school is named only with its consent.", "لا تُسمّى مدرسة إلا بموافقتها."),
      T("What runs on our own pages stays with Marketing.", "ما يُنشر على صفحاتنا يبقى للتسويق."),
    ],
  }),
  role({
    id: "talent",
    title: T("Talent scout", "مستقطب المواهب"),
    lead: T("The talent scout finds the people who would build, sell or advise with Databayt, paid or by commission.", "مستقطب المواهب يجد من يبني أو يبيع أو ينصح مع Databayt، بأجر أو بعمولة."),
    start: ["Someone who could help is found", "يُعثر على من يمكنه المساعدة"],
    find: ["It reads contributors, communities and applications", "يقرأ المساهمين والمجتمعات والطلبات"],
    board: ["A card on the people board", "بطاقة على لوحة الأشخاص"],
    write: ["It writes a short, honest invitation", "يكتب دعوة قصيرة وصادقة"],
    send: ["Sent by email or the platform's message", "يُرسل بالبريد أو برسالة المنصة"],
    end: ["You hear of a reply or a call", "يصلك خبر رد أو مكالمة"],
    whom: [
      T("Open-source contributors", "المساهمون في المصدر المفتوح"),
      T("Interns", "المتدربون"),
      T("Freelancers for a project", "المستقلون لمشروع"),
      T("Campus ambassadors", "سفراء الجامعات"),
      T("Sales reps on commission", "مندوبو المبيعات بالعمولة"),
      T("Advisors and mentors", "المستشارون والموجهون"),
      T("Board members", "أعضاء مجلس الإدارة"),
    ],
    where: [
      T("Who already opened an issue or a pull request", "من فتح قضية أو طلب دمج"),
      T("University clubs and developer communities", "نوادي الجامعات ومجتمعات المطورين"),
      T("Teachers and staff at our schools", "المعلمون والموظفون في مدارسنا"),
    ],
    writes: [
      T("An invitation that says what is paid and what is not", "دعوة تقول ما هو مدفوع وما ليس كذلك"),
      T("A short role note", "وصف دور قصير"),
    ],
    rules: [
      T("Pay and commission come only from approved terms.", "الأجر والعمولة من الشروط المعتمدة فقط."),
      T("A person who joins is set up in the Kun app, never by hand.", "من ينضم يُجهَّز في تطبيق كن، لا يدوياً."),
    ],
  }),
  role({
    id: "scout",
    title: T("Opportunity scout", "كشّاف الفرص"),
    lead: T("The opportunity scout keeps watch for the odd chances no other role covers, and names who should own each one.", "كشّاف الفرص يترقّب الفرص غير المألوفة التي لا يغطيها دور آخر، ويسمّي من يملك كل واحدة."),
    start: ["An odd chance shows up", "تظهر فرصة غير مألوفة"],
    find: ["It reads news, calls and what partners pass on", "يقرأ الأخبار والدعوات وما يمرره الشركاء"],
    board: ["A card with the role that should own it", "بطاقة بالدور الذي يجب أن يملكها"],
    write: ["It writes a one-paragraph case for the owner", "يكتب حجة من فقرة واحدة للمالك"],
    send: ["Sent after his yes, by the role that owns it", "يُرسل بعد موافقته، من الدور الذي يملكها"],
    end: ["You hear what came of it", "يصلك ما آلت إليه"],
    whom: [
      T("CSR budgets of banks and telecoms", "ميزانيات المسؤولية الاجتماعية للبنوك والاتصالات"),
      T("Endowments (awqaf) and zakat funds for education", "الأوقاف وصناديق الزكاة للتعليم"),
      T("Philanthropists who fund schools", "المحسنون الذين يموّلون المدارس"),
      T("Embassy and cultural programmes", "برامج السفارات والبرامج الثقافية"),
      T("Diaspora associations", "جمعيات المغتربين"),
      T("Hackathons and bounties", "الهاكاثونات والمكافآت"),
      T("Data and research partnerships; acquisition interest", "شراكات البيانات والبحث؛ واهتمام الاستحواذ"),
    ],
    where: [
      T("CSR and foundation reports", "تقارير المسؤولية الاجتماعية والمؤسسات"),
      T("Embassy and community notices", "إعلانات السفارات والجاليات"),
      T("Anything another role marked \"not mine\"", "كل ما علّمه دور آخر «ليس لي»"),
    ],
    writes: [
      T("A short case: what it is, what it is worth, who owns it", "حجة قصيرة: ما هي، وكم تساوي، ومن يملكها"),
    ],
    rules: [
      T("It hands a chance to its owner role; it does not keep it.", "يسلّم الفرصة للدور المالك؛ ولا يحتفظ بها."),
      T("Acquisition talk goes straight to the owner, nowhere else.", "حديث الاستحواذ يذهب مباشرة إلى المالك، لا إلى غيره."),
    ],
  }),
]
