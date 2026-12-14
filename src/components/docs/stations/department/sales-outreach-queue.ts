// docs/stations/department/sales-outreach-queue — Outreach's queue as a folder: the four brands, and in each the lanes it messages. The app's Queue tab reads its brands and lanes from here.
// A lane is who receives the message. Each brand lists its own buyers first, then the five every brand has (sales-outreach-lanes).
import type { FlowStep, Page, PageCard, Text } from "../../config.ts"
import { C, S, T } from "../helpers.ts"
import { ID } from "./sales-id.ts"
import { type Audience, BROKERS, BUSINESSES, HOGWARTS_MARKETERS, HOSTS, planned, role, SCHOOLS, shared, TENANTS } from "./sales-outreach-lanes.ts"

export interface QueueBrandDocs {
  id: "hogwarts" | "mkan" | "kun" | "databayt"
  title: Text
  mark: PageCard["mark"]
  lead: Text
  audiences: Audience[]
}

export const QUEUE_BRANDS: QueueBrandDocs[] = [
  {
    id: "hogwarts",
    title: T("Hogwarts", "هوغورتس"),
    mark: "Library",
    lead: T("Who the school platform writes to. Schools see the name Balqalam.", "من تراسلهم منصة المدارس. والمدارس ترى اسم بالقلم."),
    audiences: [
      SCHOOLS,
      planned("groups", T("Groups", "المجموعات"), "Layers", T("Owners who run several schools.", "ملاك يديرون عدة مدارس.")),
      planned("nurseries", T("Nurseries", "الحضانات"), "Box", T("Nurseries and kindergartens.", "الحضانات ورياض الأطفال.")),
      planned("institutes", T("Institutes", "المعاهد"), "BookOpen", T("Training and language centres.", "مراكز التدريب واللغات.")),
      planned("universities", T("Universities", "الجامعات"), "Library", T("Universities and colleges.", "الجامعات والكليات.")),
      planned("ministries", T("Ministries", "الوزارات"), "ShieldCheck", T("Education ministries and authorities.", "وزارات التعليم وهيئاته.")),
      planned("charities", T("Charities", "الجمعيات"), "LifeBuoy", T("Organisations that run or fund schools.", "منظمات تدير المدارس أو تموّلها.")),
      ...shared(T("Hogwarts", "هوغورتس"), { board: true, marketers: HOGWARTS_MARKETERS }),
    ],
  },
  {
    id: "mkan",
    title: T("Mkan", "مكان"),
    mark: "KeyRound",
    lead: T("Who the rental marketplace writes to: both sides of a home, and the people in between.", "من يراسلهم سوق الإيجار: طرفا المنزل، ومن بينهما."),
    audiences: [
      HOSTS,
      BROKERS,
      TENANTS,
      planned("hotels", T("Hotels", "الفنادق"), "Package", T("Hotels and furnished apartments.", "الفنادق والشقق المفروشة.")),
      planned("developers", T("Developers", "المطوّرون"), "Wrench", T("Firms that build homes and hold empty units.", "شركات تبني المنازل ولديها وحدات شاغرة.")),
      planned("employers", T("Employers", "المؤسسات"), "Briefcase", T("Organisations that house their staff.", "جهات تُسكن موظفيها.")),
      ...shared(T("Mkan", "مكان")),
    ],
  },
  {
    id: "kun",
    title: T("Kun", "كُن"),
    mark: "terminal",
    lead: T("Who the code machine writes to. Every lane is planned: there is no list yet.", "من تراسلهم آلة الكود. كل المسارات مخططة: لا قائمة بعد."),
    audiences: [
      planned("studios", T("Studios", "الاستوديوهات"), "CodeXml", T("Software houses that would build with Kun.", "بيوت البرمجة التي قد تبني بكُن.")),
      planned("developers", T("Developers", "المطوّرون"), "terminal", T("Developers who would use it, or contribute to it.", "مطورون قد يستخدمونه أو يساهمون فيه.")),
      planned("teams", T("Teams", "الفرق"), "Users", T("Tech teams inside companies.", "فرق التقنية داخل الشركات.")),
      planned("universities", T("Universities", "الجامعات"), "Library", T("Computing departments that could teach with it.", "أقسام الحاسوب التي قد تدرّس به.")),
      ...shared(T("Kun", "كُن")),
    ],
  },
  {
    id: "databayt",
    title: T("Databayt", "داتابيت"),
    mark: "Globe",
    lead: T("Who the company writes to in its own name.", "من تراسلهم الشركة باسمها."),
    audiences: [
      BUSINESSES,
      role("tenders", T("Tenders", "المناقصات"), "FileSignature", T("Public and private bids for software.", "عطاءات البرمجيات العامة والخاصة.")),
      role("contracts", T("Contracts", "العقود"), "ScrollText", T("Posted work that Databayt can take on.", "أعمال معلنة يمكن لداتابيت تنفيذها.")),
      role("talent", T("Talent", "المواهب"), "User", T("People who could join the team.", "أشخاص قد ينضمون إلى الفريق.")),
      ...shared(T("Databayt", "داتابيت"), { board: true, roles: true }),
    ],
  },
]

const way = (a: Audience): FlowStep[] => [
  { kind: "start", text: a.list },
  { kind: "step", text: a.opener },
  { kind: "step", text: a.gate },
  a.status === "planned" ? S("end", "Nothing is sent yet", "لا يُرسل شيء بعد", undefined, "planned") : S("end", "It goes out, and the reply comes back to you", "تخرج، ويعود الرد إليك", undefined, a.status),
]

const QUEUE = `${ID}-outreach-queue`

export const QUEUE_CARDS: PageCard[] = QUEUE_BRANDS.map((b) => C(`${QUEUE}-${b.id}`, b.mark, b.lead.en, b.lead.ar))

/** The brand folders and their lane pages, each parent before its children. */
export const QUEUE_PAGES: Page[] = QUEUE_BRANDS.flatMap((brand) => {
  const folder = `${QUEUE}-${brand.id}`
  return [
    {
      id: folder,
      parent: QUEUE,
      title: brand.title,
      lead: brand.lead,
      blocks: [{ head: T("Its lanes", "مساراته"), cards: brand.audiences.map((a) => C(`${folder}-${a.id}`, a.mark, a.lead.en, a.lead.ar)) }],
    },
    ...brand.audiences.map((a) => ({
      id: `${folder}-${a.id}`,
      parent: folder,
      title: a.title,
      lead: a.lead,
      blocks: [
        { head: T("From the list to the message", "من القائمة إلى الرسالة"), flow: way(a) },
        { head: T("Where it stands", "أين وصل"), items: [a.state] },
      ],
    })),
  ]
})
