// docs/guide/wallet/refs — where the shared economy comes from. A link is listed only when it opened on 2026-12-24.
import type { Page } from "../../config.ts"
import { T } from "../../stations/helpers.ts"

export const REFS: Page = {
  id: "wallet-refs",
  parent: "wallet",
  title: T("References", "المراجع"),
  heading: T("Where the ideas come from", "من أين جاءت الأفكار"),
  lead: T("The books and people behind our shared economy, then our own rules written out in full.", "الكتب والأشخاص وراء اقتصادنا التشاركي، ثم قواعدنا نحن مكتوبة كاملة."),
  blocks: [
    {
      head: T("Compassion and contract", "التراحم والتعاقد"),
      links: [
        { text: T("رحلتي الفكرية: في البذور والجذور والثمر", "رحلتي الفكرية: في البذور والجذور والثمر"), by: T("Abdelwahab Elmessiri, his memoir. This article is about its two bonds", "عبد الوهاب المسيري، سيرته الفكرية. وهذا مقال عن الرابطتين فيها"), url: "https://www.omandaily.om/article/1160715" },
        { text: T("The social bond between contract and compassion", "الرابطة الاجتماعية بين التعاقد والتراحم"), by: T("Moataz al-Khatib, on Elmessiri's distinction. In Arabic", "معتز الخطيب، عن تمييز المسيري بينهما"), url: "https://islamonline.net/32293" },
      ],
    },
    {
      head: T("Rights and work", "الحقوق والعمل"),
      links: [
        { text: T("Qas al-Haq", "قص الحق"), by: T("Jamel Akbar. Work gives a right in what it makes", "جميل أكبر. العمل يعطي حقاً في ما يصنعه"), url: "https://en.jamelakbar.com/" },
        { text: T("Qas al-Haq, a talk in two parts", "قص الحق، محاضرة من جزأين"), by: T("Ummatics, 2024. In English", "Ummatics، ‏2024. بالإنجليزية"), url: "https://ummatics.org/colloquium-qas-al-haq-an-alternative-to-capitalism-nation-state-parts-i-ii/" },
        { text: T("Responsibility and the Traditional Muslim Built Environment", "المسؤولية والبيئة العمرانية الإسلامية التقليدية"), by: T("Jamel Akbar, MIT, 1984. Who owns, who controls, who uses", "جميل أكبر، MIT، ‏1984. من يملك ومن يسيطر ومن يستعمل"), url: "https://dspace.mit.edu/handle/1721.1/15572" },
      ],
    },
    {
      head: T("Partnership", "الشراكة"),
      links: [
        { text: T("Khedr W Business", "خضر و بزنس"), by: T("Dr. Mohamed Hossam Khedr, on YouTube", "د. محمد حسام خضر، على يوتيوب"), url: "https://www.youtube.com/@khedrwb" },
        { text: T("رائد الأعمال Inside Out", "رائد الأعمال Inside Out"), by: T("His book, described on his own site", "كتابه، كما يعرّفه موقعه"), url: "https://ratteb.com/mohamed-hossam-khedr-2" },
      ],
    },
    {
      head: T("Our own rules", "قواعدنا"),
      links: [
        { text: T("Shared economy", "الاقتصاد التشاركي"), by: T("The rule for salaries and scores, with its example", "قاعدة الرواتب والدرجات مع مثالها"), url: "https://github.com/databayt/hogwarts/blob/main/content/docs-en/shared-economy.mdx" },
        { text: T("The share economy contract", "عقد الاقتصاد التشاركي"), by: T("Kun docs. The clauses and all the sources", "وثائق كن. البنود وكل المصادر"), url: "https://kun.databayt.org/en/docs/share-economy" },
        { text: T("Mathematics", "الرياضيات"), by: T("Kun docs. The arithmetic of a point", "وثائق كن. حساب النقطة"), url: "https://kun.databayt.org/en/docs/mathematics" },
      ],
    },
  ],
}
