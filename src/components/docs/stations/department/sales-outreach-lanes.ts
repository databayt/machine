// docs/stations/department/sales-outreach-lanes — the lanes of Outreach's queue: what one is, the built ones,
// and the four every brand has (Partners, Sponsors, Funding, Press).
import type { PageCard, Text } from "../../config.ts"
import { T } from "../helpers.ts"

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

const PERSON = T("A person reads it and sends it.", "يقرؤها شخص ويرسلها.")

/** A lane with no list and no opener yet. */
export const planned = (id: string, title: Text, mark: PageCard["mark"], lead: Text): Audience => ({
  id,
  title,
  mark,
  lead,
  list: T("None yet.", "لا توجد بعد."),
  opener: T("Not written.", "لم تُكتب."),
  gate: PERSON,
  state: T("Planned.", "مخطط."),
  status: "planned",
})

/** A lane whose Opportunities role already works, but which has no queue of its own. */
export const role = (id: string, title: Text, mark: PageCard["mark"], lead: Text): Audience => ({
  id,
  title,
  mark,
  lead,
  list: T("The board of its role under Opportunities.", "لوحة دورها ضمن الفرص."),
  opener: T("The role writes each one.", "يكتب الدور كل رسالة."),
  gate: PERSON,
  state: T("The role works under Opportunities. It is not a queue yet.", "الدور يعمل ضمن الفرص. وليس طابوراً بعد."),
  status: "gap",
})

/** The programmes the funding board already tags with a brand. */
const onBoard = (id: "sponsors" | "funding", brand: Text): Pick<Audience, "list" | "opener" | "gate" | "state"> => ({
  list: T(`The funding board in the Databayt CRM: the programmes whose beneficiary is ${brand.en}.`, `لوحة التمويل في CRM داتابيت: البرامج التي المستفيد منها ${brand.ar}.`),
  opener:
    id === "sponsors"
      ? T("The sponsor opener, in Arabic and English.", "رسالة الرعاة، بالعربية والإنجليزية.")
      : T("One per type (investor, accelerator, grant), in Arabic and English.", "رسالة لكل نوع (مستثمر، مسرّعة، منحة)، بالعربية والإنجليزية."),
  gate: T("Ten programmes are drawn at a time across every beneficiary, and one yes covers the ten.", "تُسحب عشرة برامج في كل مرة من كل المستفيدين، وموافقة واحدة تغطي العشرة."),
  state: T("Built in the Business department, and listed in the app's Queue tab.", "مبني في قسم الأعمال، ومعروض في تبويب الطابور بالتطبيق."),
})

/** Hogwarts' commission is decided (D-20261202): 30% of what a school pays in its first year. */
export const HOGWARTS_MARKETERS: Audience = {
  id: "marketers",
  title: T("Marketers", "المسوّقون"),
  mark: "Megaphone",
  lead: T("People who bring schools and are paid only when a school pays.", "من يأتون بالمدارس ولا يُدفع لهم إلا حين تدفع المدرسة."),
  list: T("No list yet. They are recruited one at a time.", "لا قائمة بعد. ويُستقطبون واحداً واحداً."),
  opener: T("30% of what each school they land pays in its first 12 months. Nothing on renewals.", "30% مما تدفعه كل مدرسة يأتون بها في أول 12 شهراً. ولا شيء عن التجديد."),
  gate: T("The commission agreement is signed before the first school.", "تُوقَّع اتفاقية العمولة قبل أول مدرسة."),
  state: T("The rate and the agreement are decided. The list and the message are not built.", "النسبة والاتفاقية محسومتان. والقائمة والرسالة لم تُبنيا."),
  status: "gap",
}

const marketersFor = (brand: Text): Audience =>
  planned("marketers", T("Marketers", "المسوّقون"), "Megaphone", T(`People who market ${brand.en} for a commission. The rate is not decided.`, `من يسوّقون لـ${brand.ar} بالعمولة. والنسبة لم تُحدَّد.`))

/** The five lanes every brand has. `board`: the funding board names it; `roles`: Opportunities works them for it. */
export const shared = (brand: Text, has: { board?: boolean; roles?: boolean; marketers?: Audience } = {}): Audience[] => {
  const partners = { title: T("Partners", "الشركاء"), lead: T(`Firms that could sell or deliver alongside ${brand.en}.`, `جهات يمكنها البيع أو التنفيذ مع ${brand.ar}.`) }
  const sponsors = { title: T("Sponsors", "الرعاة"), lead: T(`Those who could pay to stand behind ${brand.en}.`, `من قد يدفع ليرعى ${brand.ar}.`) }
  const funding = { title: T("Funding", "التمويل"), lead: T(`Investors, accelerators and grants for ${brand.en}.`, `المستثمرون والمسرّعات والمنح لـ${brand.ar}.`) }
  const press = { title: T("Press", "الإعلام"), lead: T(`Journalists, podcasts and awards that could tell the story of ${brand.en}.`, `الصحفيون والبودكاست والجوائز التي قد تروي قصة ${brand.ar}.`) }
  const make = has.roles ? role : planned
  const money = (id: "sponsors" | "funding", of: { title: Text; lead: Text }, mark: PageCard["mark"]): Audience =>
    has.board ? { id, mark, ...of, ...onBoard(id, brand) } : planned(id, of.title, mark, of.lead)
  return [
    has.marketers ?? marketersFor(brand),
    make("partners", partners.title, "Share2", partners.lead),
    money("sponsors", sponsors, "Coins"),
    money("funding", funding, "HandCoins"),
    make("press", press.title, "Mic", press.lead),
  ]
}

export const SCHOOLS: Audience = {
  id: "schools",
  title: T("Schools", "المدارس"),
  mark: "Users",
  lead: T("Private schools that could run on the platform.", "المدارس الخاصة التي يمكن أن تعمل على المنصة."),
  list: T("The Hogwarts CRM, drawn from the fit ranking, bottom first.", "CRM هوغورتس، تُسحب من ترتيب الملاءمة، من الأسفل أولاً."),
  opener: T("The WhatsApp and email openers of the Hogwarts line.", "رسائل الافتتاح في خط هوغورتس، واتساب وبريد."),
  gate: T("Its wave is approved first, then you send each one.", "تُعتمد موجتها أولاً، ثم ترسل كل واحدة."),
  state: T("Built. Sending on its own waits for the paired WhatsApp line.", "مبني. والإرسال وحده ينتظر ربط خط واتساب."),
}

export const HOSTS: Audience = {
  id: "hosts",
  title: T("Hosts", "المضيفون"),
  mark: "KeyRound",
  lead: T("Owners whose homes can be listed.", "أصحاب المنازل التي يمكن عرضها."),
  list: T("The hosts in the Mkan CRM. Most need their number found first.", "المضيفون في CRM مكان. وأكثرهم يلزم إيجاد رقمه أولاً."),
  opener: T("First touch and handover with a claim link, in Arabic and English.", "المحاولة الأولى والتسليم برابط المطالبة، بالعربية والإنجليزية."),
  gate: PERSON,
  state: T("Partly built: drafts are written to an outbox.", "مبني جزئياً: المسودات تُكتب في صندوق صادر."),
  status: "gap",
}

export const BROKERS: Audience = {
  id: "brokers",
  title: T("Brokers", "الوسطاء"),
  mark: "Handshake",
  lead: T("Brokers and agencies who rent homes out. An agency is a kind of broker, not a lane of its own.", "الوسطاء والمكاتب الذين يؤجّرون المنازل. والمكتب نوع من الوسطاء، لا مسار مستقل."),
  list: T("The broker directory, built from the CRM and the listings.", "دليل الوسطاء، المبني من CRM والإعلانات."),
  opener: T("What is free, and at what price.", "ما المتاح، وبأي سعر."),
  gate: T("At most 2 a day, value first.", "رسالتان في اليوم على الأكثر، والفائدة أولاً."),
  state: T("Partly built: the directory and the price ask exist.", "مبني جزئياً: الدليل وسؤال الأسعار موجودان."),
  status: "gap",
}

export const TENANTS: Audience = {
  id: "tenants",
  title: T("Tenants", "المستأجرون"),
  mark: "UserSearch",
  lead: T("People looking for a home who left a number.", "من يبحثون عن منزل وتركوا رقماً."),
  list: T("The tenants in the Mkan CRM.", "المستأجرون في CRM مكان."),
  opener: T("The homes that match what they asked for.", "المنازل المطابقة لما طلبوه."),
  gate: T("The job asks before it messages anyone.", "المهمة تسأل قبل أن تراسل أحداً."),
  state: T("Partly built.", "مبني جزئياً."),
  status: "gap",
}

export const BUSINESSES: Audience = {
  id: "businesses",
  title: T("Businesses", "الشركات"),
  mark: "Briefcase",
  lead: T("Businesses with no website, or a weak one. The sector is a filter, not a lane.", "شركات بلا موقع، أو بموقع ضعيف. والقطاع مرشِّح، لا مسار."),
  list: T("The website leads, found and checked by the leads script.", "عملاء المواقع، يجدهم ويفحصهم نص العملاء."),
  opener: T("One finding about their site and one build like it.", "ملاحظة واحدة عن موقعهم ومشروع شبيه."),
  gate: T("A person approves every first touch.", "يعتمد شخص كل رسالة أولى."),
  state: T("Sends one first email a day from the Queue in Messages. The app's menu also shows these leads under Kun.", "يرسل رسالة أولى واحدة يومياً من قائمة الإرسال في الرسائل. وقائمة التطبيق تعرض هؤلاء العملاء تحت كُن أيضاً."),
}
