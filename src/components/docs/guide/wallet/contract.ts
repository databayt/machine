// docs/guide/wallet/contract — KunCoin and the smart contracts, as kun/contracts has them: written, tested, not deployed.
// KunCoin is the name of the balance contracts/src/Points.sol keeps; the page says what that contract does and nothing more.
import type { Page } from "../../config.ts"
import { B, S, T } from "../../stations/helpers.ts"

export const COIN: Page = {
  id: "wallet-coin",
  parent: "wallet",
  title: T("KunCoin", "كن كوين"),
  heading: T("KunCoin is work, counted", "كن كوين هي العمل معدوداً"),
  lead: T(
    "One accepted point is one KunCoin. It says how much of the company's work is yours. It does not exist on any chain yet.",
    "كل نقطة مقبولة هي كن كوين واحدة. تقول كم من عمل الشركة هو عملك. وهي غير موجودة على أي سلسلة بعد.",
  ),
  blocks: [
    {
      head: T("From an issue to a coin", "من القضية إلى العملة"),
      flow: [
        S("start", "An issue carries its points before the work starts", "تحمل القضية نقاطها قبل أن يبدأ العمل"),
        S("step", "The work is accepted and written in the ledger", "يُقبل العمل ويُكتب في السجلّ"),
        S("step", "The owners check the month and sign it", "يراجع المالكون الشهر ويوقّعونه"),
        S("step", "You claim your coins for that month, once, with a proof", "تطالب بعملاتك عن ذلك الشهر مرة واحدة ومعها دليل"),
        S("ask", "Is there money above every salary?", "هل يوجد مال فوق كل الرواتب؟", undefined, undefined, [
          B("no", "لا", [S("end", "The coins stay in your name as your record", "تبقى العملات باسمك سجلاً لعملك")]),
          B("yes", "نعم", [S("end", "Your coins over everyone's coins is your share of it", "عملاتك على عملات الجميع هي حصتك منه")]),
        ]),
      ],
    },
    {
      head: T("What it is", "ما هي"),
      items: [
        T("Earned only by accepted work, technical or not.", "تُكتسب بالعمل المقبول وحده، تقنياً كان أو غير تقني."),
        T("Tied to you. It cannot be sent, sold or bought.", "مرتبطة بك. لا تُرسل ولا تُباع ولا تُشترى."),
        T("Counted to a thousandth, so a task shared by three splits without losing anything.", "تُعدّ حتى جزء من ألف، فتُقسم مهمة بين ثلاثة دون أن يضيع شيء."),
        T("If you lose your wallet, the owners can move your coins to your new one.", "إن فقدت محفظتك ينقل المالكون عملاتك إلى محفظتك الجديدة."),
      ],
    },
    {
      head: T("What it is not", "ما ليست"),
      items: [
        T("Not an investment, and not for sale to anyone.", "ليست استثماراً، وليست للبيع لأحد."),
        T("Not a fixed price. It is a share of one month's money, and some months have none.", "ليست سعراً ثابتاً. هي حصة من مال شهر واحد، وبعض الشهور لا مال فيها."),
        T("Not needed for your salary. The equal rounds do not look at coins.", "لا يحتاجها راتبك. فالجولات المتساوية لا تنظر إلى العملات."),
      ],
    },
  ],
}

export const CONTRACT: Page = {
  id: "wallet-contract",
  parent: "wallet",
  title: T("Contract", "العقد"),
  heading: T("The smart contract", "العقد الذكي"),
  lead: T(
    "Five small programs that repeat our arithmetic where nobody can change it quietly. They are written and tested. None is running, and none holds money.",
    "خمسة برامج صغيرة تعيد حسابنا في مكان لا يغيّره أحد بصمت. وهي مكتوبة ومختبَرة. لا يعمل أي منها بعد، وليس فيها مال.",
  ),
  blocks: [
    {
      head: T("A month, once it runs", "شهر واحد، حين يعمل"),
      flow: [
        S("start", "The month ends", "ينتهي الشهر"),
        S("step", "Ledger records a seal of the month's lines. It can never be changed", "يسجّل Ledger ختم أسطر الشهر. ولا يمكن تغييره أبداً"),
        S("step", "Each person claims their KunCoin", "يطالب كل شخص بعملاته من كن كوين"),
        S("ask", "Did the equal rounds meet every salary?", "هل أكملت الجولات المتساوية كل الرواتب؟", undefined, undefined, [
          B("no", "لا", [S("end", "The money was shared by compassion. The contract has nothing to pay", "قُسم المال بالتراحم. ولا شيء يدفعه العقد")]),
          B("yes", "نعم", [
            S("step", "The owners put what is left into Payout, once", "يضع المالكون ما تبقّى في Payout مرة واحدة"),
            S("end", "Each person claims their share by KunCoin", "يطالب كل شخص بحصته حسب كن كوين"),
          ]),
        ]),
      ],
    },
    {
      head: T("The five contracts", "العقود الخمسة"),
      items: [
        T("Ledger: one seal a month over the accepted work. No money, no names.", "Ledger: ختم واحد كل شهر على العمل المقبول. لا مال ولا أسماء."),
        T("Points: the KunCoin each person holds. It has no way to send or sell.", "Points: ما يملكه كل شخص من كن كوين. وليس فيه أي طريقة للإرسال أو البيع."),
        T("Pool: the community pool, 5% of revenue.", "Pool: صندوق المجتمع، 5% من الإيراد."),
        T("NeedsFund: 2.5% of net profit, for teammates in need.", "NeedsFund: ‏2.5% من صافي الربح، لمن يحتاج من الفريق."),
        T("Payout: the money above every salary, shared by KunCoin.", "Payout: المال الذي فوق كل الرواتب، يُقسم حسب كن كوين."),
      ],
    },
    {
      head: T("What keeps it safe", "ما يحفظ أمانه"),
      items: [
        T("Several founders sign together. Never one key.", "يوقّع عدة مؤسسين معاً. ولا يكفي مفتاح واحد أبداً."),
        T("Every contract that can hold money has a small limit and a pause switch.", "لكل عقد يحفظ مالاً حد صغير ومفتاح إيقاف."),
        T("No key ever enters Kun, a file or GitHub. An agent signs nothing.", "لا يدخل أي مفتاح إلى كن ولا إلى ملف ولا إلى GitHub. والوكيل لا يوقّع شيئاً."),
      ],
    },
    {
      head: T("Before it can run", "قبل أن يعمل"),
      items: [
        T("The team agrees on sharing by KunCoin above the salaries. Today it is a proposal.", "يوافق الفريق على القسمة حسب كن كوين فوق الرواتب. وهي اليوم اقتراح."),
        T("The founders choose the chain, create the shared wallet and approve the fees.", "يختار المؤسسون السلسلة، وينشئون المحفظة المشتركة، ويوافقون على الرسوم."),
        T("Lawyers check each country before anyone there is paid this way.", "يراجع القانونيون كل بلد قبل أن يُدفع لأحد فيه بهذه الطريقة."),
        T("An independent reviewer reads the code before the limits are raised.", "يقرأ مراجع مستقل البرنامج قبل رفع الحدود."),
      ],
    },
    {
      head: T("Read the code", "اقرأ البرنامج"),
      links: [
        { text: T("The contracts", "العقود"), by: T("The code and its tests, on GitHub", "البرنامج واختباراته على GitHub"), url: "https://github.com/databayt/kun/tree/main/contracts" },
        { text: T("How each one works", "كيف يعمل كل واحد"), by: T("Kun docs", "وثائق كن"), url: "https://kun.databayt.org/en/docs/contracts" },
      ],
    },
  ],
}
