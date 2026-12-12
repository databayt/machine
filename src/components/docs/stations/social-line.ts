// docs/stations/social-line — the Social line: how a post travels from an order to a digest that improves the next one. Four station pages,
// each a long chart (social-chart.ts) whose cards open a dialog (social-detail.ts) and, where a setting exists, its live control
// (loop-switches-pure.ts). Written from kun#357 (the social pipeline) and kun#376 (loops on the clock, D-20261212-loops-on-the-clock).
import type { Page } from "../config.ts"
import { SOCIAL_CHARTS } from "./social-chart.ts"
import { SOCIAL_DETAILS } from "./social-detail.ts"
import { C, T } from "./helpers.ts"

export const SOCIAL_LINE_ID = "social-line"
const L = SOCIAL_LINE_ID

export const SOCIAL_LINE: Page[] = [
  {
    id: L,
    title: T("Social line", "خط السوشيال"),
    lead: T(
      "An order for a post becomes a master, then a variant for each platform. Two checks approve it, a queue per platform publishes it, each publish readies the next draft, and every ten posts a digest improves the template.",
      "طلب منشور يصير أصلاً ثم نسخة لكل منصة. يعتمدها فحصان، وطابور لكل منصة ينشرها، وكل نشر يجهّز المسودة التالية، وكل عشرة منشورات يحسّن ملخص القالب.",
    ),
    blocks: [
      {
        head: T("The eight stations", "المحطات الثماني"),
        cards: [
          C(`${L}-order`, "Inbox", "1 and 2: an order comes in, the master is written.", "1 و2: يصل الطلب ويُكتب الأصل."),
          C(`${L}-variants`, "Split", "3 and 4: a variant for each platform, then the gate.", "3 و4: نسخة لكل منصة ثم البوابة."),
          C(`${L}-queue`, "ListChecks", "5, 6 and 7: the queue, the drain, the substitute.", "5 و6 و7: الطابور والتصريف والبديل."),
          C(`${L}-digest`, "ChartColumn", "8: a digest every ten posts, then template v+1.", "8: ملخص كل عشرة منشورات ثم القالب v+1."),
        ],
      },
      {
        head: T("Always true here", "ما يسري هنا دائماً"),
        items: [
          T("Brands go in this order: Hogwarts (Balqalam), Mkan, Kun, Databayt.", "العلامات تمضي بهذا الترتيب: هوغورتس (بلقلم) ومكان وكُن وداتابايت."),
          T("Arabic is written first and English mirrors it. Only a variant is ever published, never the master.", "تُكتب العربية أولاً وتعكسها الإنجليزية. والنسخة وحدها تُنشر، لا الأصل."),
          T("No person says yes to a post: the craft gate and media-qa do. A person can still pause, edit or move it.", "لا يوافق شخص على منشور: بوابة الصنعة وmedia-qa تفعلان. ويبقى للشخص أن يوقفه أو يعدّله أو ينقله."),
        ],
      },
      {
        head: T("The issues behind it", "القضايا خلفه"),
        items: [
          T("kun#357 is the social pipeline, kun#376 the loops on the clock, and machine#175 this app's part.", "kun#357 خط السوشيال، وkun#376 الحلقات على الساعة، وmachine#175 جزء هذا التطبيق."),
          T("The decision is D-20261212-loops-on-the-clock.", "القرار هو D-20261212-loops-on-the-clock."),
        ],
      },
    ],
  },
  {
    id: `${L}-order`,
    parent: L,
    title: T("Order and master", "الطلب والأصل"),
    lead: T("Three doors bring an order. It becomes one master post, Arabic first. Click a card to see why and when it fails.", "ثلاثة أبواب تجلب الطلب. فيصير منشوراً أصلاً واحداً بالعربية أولاً. اضغط بطاقة لترى السبب ومتى تفشل."),
    blocks: [{ head: T("From an order to a master", "من الطلب إلى الأصل"), phases: SOCIAL_CHARTS.order, details: SOCIAL_DETAILS.order }],
  },
  {
    id: `${L}-variants`,
    parent: L,
    title: T("Variants and gate", "النسخ والبوابة"),
    lead: T("Each platform gets a tweak, a share or nothing. Then two checks decide, with no person's yes.", "كل منصة تأخذ تعديلاً أو مشاركة أو لا شيء. ثم يحسم فحصان دون موافقة شخص."),
    blocks: [{ head: T("From a master to an approved variant", "من الأصل إلى نسخة معتمدة"), phases: SOCIAL_CHARTS.variants, details: SOCIAL_DETAILS.variants }],
  },
  {
    id: `${L}-queue`,
    parent: L,
    title: T("Queue and drain", "الطابور والتصريف"),
    lead: T("Each platform has a queue. The drain publishes what is due, and each publish readies the next draft.", "لكل منصة طابور. والتصريف ينشر ما حان وقته، وكل نشر يجهّز المسودة التالية."),
    blocks: [{ head: T("From the queue to the substitute", "من الطابور إلى البديل"), phases: SOCIAL_CHARTS.queue, details: SOCIAL_DETAILS.queue }],
  },
  {
    id: `${L}-digest`,
    parent: L,
    title: T("Digest", "الملخص"),
    lead: T("Every ten posts of a brand, a digest reads what worked and the template gets its next version.", "كل عشرة منشورات لعلامة يقرأ ملخص ما نجح ويأخذ القالب نسخته التالية."),
    blocks: [{ head: T("From ten posts to a better template", "من عشرة منشورات إلى قالب أفضل"), phases: SOCIAL_CHARTS.digest, details: SOCIAL_DETAILS.digest }],
  },
]
