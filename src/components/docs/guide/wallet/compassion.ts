// docs/guide/wallet/compassion — the equal rounds. The rule is hogwarts' content/docs-en/shared-economy.mdx and kun's ledger.mjs `split`;
// the distinction between the two bonds is Elmessiri's, the way we share money by it is ours.
import type { Page } from "../../config.ts"
import { B, S, T } from "../../stations/helpers.ts"

export const COMPASSION: Page = {
  id: "wallet-compassion",
  parent: "wallet",
  title: T("Compassion", "التراحم"),
  heading: T("Compassion first, then the contract", "التراحم أولاً، ثم التعاقد"),
  lead: T(
    "Until every salary is met we share the way a family does: equal parts, and the lowest salary is met first. After that, a clear contract pays each effort.",
    "إلى أن تكتمل كل الرواتب نقسم كما تفعل الأسرة: أنصبة متساوية، وأدنى راتب يكتمل أولاً. وبعد ذلك يعوّض عقد واضح كل جهد.",
  ),
  blocks: [
    {
      head: T("The equal rounds, each month", "الجولات المتساوية، كل شهر"),
      flow: [
        S("start", "Money comes in; running costs and the 5% community pool come off", "يصل المال، وتُخصم التكاليف و5% لصندوق المجتمع"),
        S("step", "It is divided equally between everyone still in the round", "يُقسم بالتساوي بين كل من بقي في الجولة"),
        S("ask", "Does an equal part reach the lowest salary?", "هل يبلغ النصيب المتساوي أدنى راتب؟", undefined, undefined, [
          B("no", "لا", [S("end", "Everyone in the round takes the same amount", "يأخذ كل من في الجولة المبلغ نفسه")]),
          B("yes", "نعم", [
            S("step", "That person takes their salary, no more, and steps out", "يأخذ صاحبه راتبه لا أكثر، ويخرج من القسمة"),
            S("step", "The rest is divided again between the others, up to the next lowest salary", "يُقسم الباقي من جديد بين الآخرين حتى أدنى راتب تالٍ"),
            S("step", "It goes on until the CEO's salary is met", "وتستمر القسمة حتى يكتمل راتب المدير التنفيذي"),
            S("end", "What is left goes to the contract", "وما تبقّى يذهب إلى العقد"),
          ]),
        ]),
      ],
    },
    { head: T("Try a month", "جرّب شهراً"), live: "rounds" },
    {
      head: T("An example", "مثال"),
      lines: [T("Four people with made-up salaries: $300, $500, $800 and $1,000.", "أربعة أشخاص برواتب افتراضية: 300 و500 و800 و1000 دولار.")],
      items: [
        T("$800 comes in: each takes $200. No salary is met yet.", "يصل 800 دولار: يأخذ كل واحد 200. لم يكتمل أي راتب."),
        T("$1,600: the first takes $300, their salary. The other three take $433 each.", "1600 دولار: يأخذ الأول راتبه 300. ويأخذ كل من الثلاثة الآخرين 433."),
        T("$2,200: $300, $500, then $700 each for the last two.", "2200 دولار: 300 ثم 500، ثم 700 لكل من الأخيرين."),
        T("$2,600: every salary is met.", "2600 دولار: تكتمل كل الرواتب."),
        T("$3,000: every salary is met and $400 is left for the contract.", "3000 دولار: تكتمل كل الرواتب ويبقى 400 للعقد."),
      ],
    },
    {
      head: T("The idea behind it", "الفكرة وراءه"),
      lines: [
        T("Elmessiri tells two bonds between people apart: التعاقد, where each side counts what it gets, and التراحم, where care for the other comes before the count.", "يميّز المسيري بين رابطتين: التعاقد، حيث يحسب كل طرف ما يأخذه، والتراحم، حيث يسبق الاهتمام بالآخر الحساب."),
        T("We need both. While money is short, nobody is weighed against anybody. Once every salary is met, a counted contract is fair to everyone.", "ونحن نحتاج الاثنين. فحين يقلّ المال لا يُوزن أحد بأحد. وحين تكتمل كل الرواتب يصير العقد المحسوب عادلاً للجميع."),
        T("The idea is his. Turning it into rounds and salaries is our own work.", "الفكرة له. أما تحويلها إلى جولات ورواتب فمن عملنا."),
      ],
    },
  ],
}
