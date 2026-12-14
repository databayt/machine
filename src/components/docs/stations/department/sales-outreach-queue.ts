// docs/stations/department/sales-outreach-queue — Outreach's queue as a folder: the four brands, and in each the lanes it messages.
// A lane is who receives the message; it has its own list and its own opener. To add one, add a row to QUEUE_BRANDS.
import type { FlowStep, Page, PageCard, Text } from "../../config.ts"
import { C, S, T } from "../helpers.ts"
import { ID } from "./sales-id.ts"

export interface Audience {
  id: string
  title: Text
  mark: PageCard["mark"]
  lead: Text
  list: Text
  opener: Text
  gate: Text
  state: Text
  /** The chart's end mark: `gap` partly built, `planned` no list and no opener yet (nothing is sent). */
  status?: "gap" | "planned"
}

export interface QueueBrandDocs {
  id: "hogwarts" | "mkan" | "kun" | "databayt"
  title: Text
  mark: PageCard["mark"]
  lead: Text
  audiences: Audience[]
}

const PERSON = T("A person reads it and sends it.", "يقرؤها شخص ويرسلها.")

const funding = (brand: Text): Audience => ({
  id: "funding",
  title: T("Funding", "التمويل"),
  mark: "HandCoins",
  lead: T(`Sponsors, investors, accelerators and grants for ${brand.en}.`, `الرعاة والمستثمرون والمسرّعات والمنح لـ${brand.ar}.`),
  list: T(`The funding board in the Databayt CRM: the programmes whose beneficiary is ${brand.en}.`, `لوحة التمويل في CRM داتابيت: البرامج التي المستفيد منها ${brand.ar}.`),
  opener: T("One per type (sponsor, investor, accelerator, grant), in Arabic and English.", "رسالة لكل نوع (راعٍ، مستثمر، مسرّعة، منحة)، بالعربية والإنجليزية."),
  gate: T("Ten programmes are drawn at a time across every beneficiary, and one yes covers the ten.", "تُسحب عشرة برامج في كل مرة من كل المستفيدين، وموافقة واحدة تغطي العشرة."),
  state: T("Built in the Business department. Not in the app's Queue tab yet.", "مبني في قسم الأعمال. وليس بعد في تبويب الطابور بالتطبيق."),
})

export const QUEUE_BRANDS: QueueBrandDocs[] = [
  {
    id: "hogwarts",
    title: T("Hogwarts", "هوغورتس"),
    mark: "Library",
    lead: T("Who the school platform writes to. Schools see the name Balqalam.", "من تراسلهم منصة المدارس. والمدارس ترى اسم بالقلم."),
    audiences: [
      {
        id: "schools",
        title: T("Schools", "المدارس"),
        mark: "Users",
        lead: T("Private schools that could run on the platform.", "المدارس الخاصة التي يمكن أن تعمل على المنصة."),
        list: T("The Hogwarts CRM, drawn from the fit ranking, bottom first.", "CRM هوغورتس، تُسحب من ترتيب الملاءمة، من الأسفل أولاً."),
        opener: T("The WhatsApp and email openers of the Hogwarts line.", "رسائل الافتتاح في خط هوغورتس، واتساب وبريد."),
        gate: T("Its wave is approved first, then you send each one.", "تُعتمد موجتها أولاً، ثم ترسل كل واحدة."),
        state: T("Built. Sending on its own waits for the paired WhatsApp line.", "مبني. والإرسال وحده ينتظر ربط خط واتساب."),
      },
      funding(T("Hogwarts", "هوغورتس")),
    ],
  },
  {
    id: "mkan",
    title: T("Mkan", "مكان"),
    mark: "KeyRound",
    lead: T("Who the rental marketplace writes to: both sides of a home, and the people in between.", "من يراسلهم سوق الإيجار: طرفا المنزل، ومن بينهما."),
    audiences: [
      {
        id: "hosts",
        title: T("Hosts", "المضيفون"),
        mark: "KeyRound",
        lead: T("Owners whose homes can be listed.", "أصحاب المنازل التي يمكن عرضها."),
        list: T("The hosts in the Mkan CRM. Most need their number found first.", "المضيفون في CRM مكان. وأكثرهم يلزم إيجاد رقمه أولاً."),
        opener: T("First touch and handover with a claim link, in Arabic and English.", "المحاولة الأولى والتسليم برابط المطالبة، بالعربية والإنجليزية."),
        gate: PERSON,
        state: T("Partly built: drafts are written to an outbox.", "مبني جزئياً: المسودات تُكتب في صندوق صادر."),
        status: "gap",
      },
      {
        id: "brokers",
        title: T("Brokers", "الوسطاء"),
        mark: "Handshake",
        lead: T("Brokers and agencies who rent homes out. An agency is a kind of broker, not a lane of its own.", "الوسطاء والمكاتب الذين يؤجّرون المنازل. والمكتب نوع من الوسطاء، لا مسار مستقل."),
        list: T("The broker directory, built from the CRM and the listings.", "دليل الوسطاء، المبني من CRM والإعلانات."),
        opener: T("What is free, and at what price.", "ما المتاح، وبأي سعر."),
        gate: T("At most 2 a day, value first.", "رسالتان في اليوم على الأكثر، والفائدة أولاً."),
        state: T("Partly built: the directory and the price ask exist.", "مبني جزئياً: الدليل وسؤال الأسعار موجودان."),
        status: "gap",
      },
      {
        id: "tenants",
        title: T("Tenants", "المستأجرون"),
        mark: "UserSearch",
        lead: T("People looking for a home who left a number.", "من يبحثون عن منزل وتركوا رقماً."),
        list: T("The tenants in the Mkan CRM.", "المستأجرون في CRM مكان."),
        opener: T("The homes that match what they asked for.", "المنازل المطابقة لما طلبوه."),
        gate: T("The job asks before it messages anyone.", "المهمة تسأل قبل أن تراسل أحداً."),
        state: T("Partly built.", "مبني جزئياً."),
        status: "gap",
      },
    ],
  },
  {
    id: "kun",
    title: T("Kun", "كُن"),
    mark: "terminal",
    lead: T("Who the code machine writes to. Both lanes are planned: there is no list yet.", "من تراسلهم آلة الكود. المساران مخططان: لا قائمة بعد."),
    audiences: [
      {
        id: "studios",
        title: T("Studios", "الاستوديوهات"),
        mark: "CodeXml",
        lead: T("Software houses that would build with Kun.", "بيوت البرمجة التي قد تبني بكُن."),
        list: T("None yet. It will live in the Kun CRM.", "لا توجد بعد. ومكانها CRM كُن."),
        opener: T("Not written.", "لم تُكتب."),
        gate: PERSON,
        state: T("Planned.", "مخطط."),
        status: "planned",
      },
      {
        id: "sponsors",
        title: T("Sponsors", "الرعاة"),
        mark: "Coins",
        lead: T("Backers of the open-source work.", "داعمو العمل مفتوح المصدر."),
        list: T("None yet. It will come from GitHub Sponsors and Open Collective.", "لا توجد بعد. ومصدرها GitHub Sponsors وOpen Collective."),
        opener: T("Not written.", "لم تُكتب."),
        gate: PERSON,
        state: T("Planned.", "مخطط."),
        status: "planned",
      },
    ],
  },
  {
    id: "databayt",
    title: T("Databayt", "داتابيت"),
    mark: "Globe",
    lead: T("Who the company writes to in its own name.", "من تراسلهم الشركة باسمها."),
    audiences: [
      {
        id: "businesses",
        title: T("Businesses", "الشركات"),
        mark: "Briefcase",
        lead: T("Businesses with no website, or a weak one. The sector is a filter, not a lane.", "شركات بلا موقع، أو بموقع ضعيف. والقطاع مرشِّح، لا مسار."),
        list: T("The website leads, found and checked by the leads script.", "عملاء المواقع، يجدهم ويفحصهم نص العملاء."),
        opener: T("One finding about their site and one build like it.", "ملاحظة واحدة عن موقعهم ومشروع شبيه."),
        gate: T("A person approves every first touch.", "يعتمد شخص كل رسالة أولى."),
        state: T("Built for drafting. The app's menu shows these leads under Kun, not in its Queue tab.", "مبني للمسودات. وقائمة التطبيق تعرض هؤلاء العملاء تحت كُن، لا في تبويب الطابور."),
      },
      {
        id: "partners",
        title: T("Partners", "الشركاء"),
        mark: "Share2",
        lead: T("Firms that could sell or deliver alongside Databayt.", "جهات يمكنها البيع أو التنفيذ مع داتابيت."),
        list: T("The Partnerships role under Opportunities.", "دور الشراكات ضمن الفرص."),
        opener: T("Not written.", "لم تُكتب."),
        gate: PERSON,
        state: T("Planned as a queue.", "مخطط كطابور."),
        status: "planned",
      },
      funding(T("Databayt", "داتابيت")),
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
