// docs/stations/outreach-line — the Outreach line: how a lead travels from a stock floor to a paying school, and how every ten sends improve
// the funnel. Four station pages, each a long chart (outreach-chart.ts) whose cards open a dialog (outreach-detail.ts) and, where a setting
// exists, its live control (loop-switches-pure.ts). Written from kun#338 (the auto-reach), kun#376 (loops on the clock) and hogwarts#596.
import type { Page } from "../config.ts"
import { OUTREACH_CHARTS } from "./outreach-chart.ts"
import { OUTREACH_DETAILS } from "./outreach-detail.ts"
import { C, T } from "./helpers.ts"

export const OUTREACH_LINE_ID = "outreach-line"
const L = OUTREACH_LINE_ID

export const OUTREACH_LINE: Page[] = [
  {
    id: L,
    title: T("Outreach line", "خط التواصل"),
    lead: T(
      "A stock of leads is kept full. The line draws from the fit ranking inside a cap and quiet hours, sends an opener, answers replies through a funnel to the payments, writes everything to Twenty, and every ten sends improves the funnel.",
      "يُبقى مخزون العملاء ممتلئاً. ويسحب الخط من ترتيب الملاءمة في حدود سقف وساعات هدوء، ويرسل افتتاحية، ويجيب الردود عبر قمع حتى الدفعات، ويكتب كل شيء في Twenty، وكل عشرة إرسالات تحسّن القمع.",
    ),
    blocks: [
      {
        head: T("The eight stations", "المحطات الثماني"),
        cards: [
          C(`${L}-order`, "Inbox", "1 and 2: an order comes in, the stock floor is kept.", "1 و2: يصل الأمر ويُحفظ حد المخزون."),
          C(`${L}-draw`, "SlidersHorizontal", "3 and 4: the draw, the caps, quiet hours and the line.", "3 و4: السحب والسقف وساعات الهدوء والخط."),
          C(`${L}-funnel`, "MessageSquareReply", "5 and 6: the opener, the reply and the chat funnel.", "5 و6: الافتتاحية والرد وقمع المحادثة."),
          C(`${L}-digest`, "ChartColumn", "7 and 8: Twenty, then a digest every ten sends.", "7 و8: Twenty ثم ملخص كل عشرة إرسالات."),
        ],
      },
      {
        head: T("Always true here", "ما يسري هنا دائماً"),
        items: [
          T("Nothing goes out before 09:00 or after 20:00 in Khartoum, nor past the daily cap, nor while the line is paused.", "لا يخرج شيء قبل 09:00 أو بعد 20:00 بتوقيت الخرطوم، ولا فوق السقف اليومي، ولا والخط موقوف."),
          T("A person takes price exceptions, discounts, contracts and anger. Someone who asked to stop is never written to again.", "يتولى شخص استثناءات السعر والخصومات والعقود والغضب. ومن طلب التوقف لا يُراسَل مرة أخرى."),
        ],
      },
      {
        head: T("The issues behind it", "القضايا خلفه"),
        items: [
          T("kun#338 is the auto-reach and kun#376 the loops on the clock. hogwarts#596 is the line, and hogwarts#597 to #599 the chat.", "kun#338 هي الوصول التلقائي وkun#376 الحلقات على الساعة. وhogwarts#596 الخط، وhogwarts#597 إلى #599 المحادثة."),
          T("machine#175 is this app's part. The decision is D-20261212-loops-on-the-clock.", "machine#175 جزء هذا التطبيق. والقرار هو D-20261212-loops-on-the-clock."),
        ],
      },
    ],
  },
  {
    id: `${L}-order`,
    parent: L,
    title: T("Order and stock", "الأمر والمخزون"),
    lead: T("An order comes from you or from the morning clock. The stock of leads is kept above its floor with scraped substitutes.", "يأتي الأمر منك أو من الساعة الصباحية. ويُبقى مخزون العملاء فوق حده ببدائل مسحوبة."),
    blocks: [{ head: T("From an order to a full stock", "من الأمر إلى مخزون ممتلئ"), phases: OUTREACH_CHARTS.order, details: OUTREACH_DETAILS.order }],
  },
  {
    id: `${L}-draw`,
    parent: L,
    title: T("Draw and line", "السحب والخط"),
    lead: T("Leads are drawn from the bottom of the fit ranking, inside a cap and quiet hours, through the one WhatsApp line a person has linked.", "يُسحب العملاء من أسفل ترتيب الملاءمة، في حدود سقف وساعات هدوء، عبر خط واتساب واحد ربطه شخص."),
    blocks: [{ head: T("From the stock to the line", "من المخزون إلى الخط"), phases: OUTREACH_CHARTS.draw, details: OUTREACH_DETAILS.draw }],
  },
  {
    id: `${L}-funnel`,
    parent: L,
    title: T("Opener and funnel", "الافتتاحية والقمع"),
    lead: T("The opener goes out, a reply meets the agent, and the chat walks the funnel to payments unless a person takes it.", "تخرج الافتتاحية، ويلقى الرد الوكيل، وتسير المحادثة في القمع حتى الدفعات ما لم يتولاها شخص."),
    blocks: [{ head: T("From an opener to a payment", "من افتتاحية إلى دفعة"), phases: OUTREACH_CHARTS.funnel, details: OUTREACH_DETAILS.funnel }],
  },
  {
    id: `${L}-digest`,
    parent: L,
    title: T("Twenty and digest", "Twenty والملخص"),
    lead: T("Every move is written to the brand's Twenty workspace, and every ten sends a digest gives the funnel its next version.", "كل حركة تُكتب في مساحة Twenty للعلامة، وكل عشرة إرسالات يعطي الملخص القمع نسخته التالية."),
    blocks: [{ head: T("From the record to a better funnel", "من السجل إلى قمع أفضل"), phases: OUTREACH_CHARTS.digest, details: OUTREACH_DETAILS.digest }],
  },
]
