// docs/guide/wallet — the Wallet folder (route /mathematics): its five sections, one page each, in the order of wallet/config.ts SECTIONS.
// Weights and rules are the ones wallet/config.ts holds; the pool is set by the company and shown as unset until it is.
import type { Page } from "../config.ts"
import { T } from "../stations/helpers.ts"

const WALLET_PAGE: Page = {
  id: "wallet",
  title: T("Wallet", "المحفظة"),
  lead: T("Money and credit in the open: what you did, how it is scored, what you are owed, and a ledger anyone can check.", "المال والتقدير في العلن: ما فعلته، وكيف يُحتسب، وما تستحقه، وسجلّ يستطيع أي شخص أن يتحقق منه."),
  blocks: [
    {
      head: T("The pages", "الصفحات"),
      items: [
        T("What you did: your GitHub contributions, drawn as a year.", "ما فعلته: مساهماتك على GitHub مرسومة كسنة."),
        T("How it is scored: the formula and its weights, written out.", "كيف يُحتسب: المعادلة وأوزانها مكتوبة."),
        T("What you are owed: your points over everyone's points, times the pool.", "ما تستحقه: نقاطك على نقاط الجميع، مضروبة في المال."),
        T("The ledger: every closed task, chained. Press Verify to check it yourself.", "السجلّ: كل مهمة مغلقة، مسلسلة. اضغط «تحقّق» لتفحصه بنفسك."),
        T("Fairness: who decides, how disputes go, and what is visible.", "العدالة: من يقرّر، وكيف تُحَلّ الخلافات، وما هو مرئي."),
      ],
    },
  ],
}

const DID_PAGE: Page = {
  id: "wallet-did",
  parent: "wallet",
  title: T("What you did", "ما فعلته"),
  lead: T("Your GitHub contributions, drawn as a year.", "مساهماتك على GitHub مرسومة كسنة."),
  blocks: [
    {
      head: T("What you see", "ما تراه"),
      items: [
        T("A grid of days, from Less to More, like the one on GitHub.", "شبكة من الأيام، من «أقل» إلى «أكثر»، كالتي على GitHub."),
        T("The totals for the year: Commits, Issues opened, Pull requests and Reviews.", "مجاميع السنة: «الإيداعات» و«قضايا فتحتها» و«طلبات الدمج» و«المراجعات»."),
        T("Press a year to change it.", "اضغط سنة لتغييرها."),
        T("Your commits in databayt repos are listed too.", "تُعرض أيضاً إيداعاتك في مستودعات databayt."),
      ],
    },
    {
      head: T("How it is counted", "كيف يُعدّ"),
      items: [
        T("It is GitHub's own counting. A commit counts on the default branch, with an email linked to your account.", "العدّ كما يعدّه GitHub. الإيداع يُحتسب على الفرع الافتراضي ببريد مرتبط بحسابك."),
        T("Issues and pull requests count when opened. Reviews count when submitted.", "القضايا وطلبات الدمج تُحتسب عند فتحها. والمراجعات عند إرسالها."),
      ],
    },
    {
      head: T("Good to know", "للعلم"),
      items: [
        T("You must be signed in to GitHub: run gh auth login in the Terminal.", "يجب أن تكون مسجلاً الدخول إلى GitHub: شغّل gh auth login في الطرفية."),
        T("Without GitHub there is an empty grid and a hint, never made-up days.", "دون GitHub تظهر شبكة فارغة وتلميح، ولا تُختلق أيام أبداً."),
      ],
    },
  ],
}

const SCORED_PAGE: Page = {
  id: "wallet-scored",
  parent: "wallet",
  title: T("How it is scored", "كيف يُحتسب"),
  lead: T("One formula, with its weights written out for everyone to read.", "معادلة واحدة، وأوزانها مكتوبة ليقرأها الجميع."),
  blocks: [
    {
      head: T("The weights", "الأوزان"),
      items: [
        T("A ledger point is worth 1: an issue you closed, at the rate it carried before it started.", "نقطة السجلّ تساوي 1: قضية أغلقتها، بالنقاط التي حملتها قبل أن تبدأ."),
        T("A pull request review is worth 0.5.", "مراجعة طلب دمج تساوي 0.5."),
        T("A pull request you opened is worth 0.5.", "طلب دمج فتحته يساوي 0.5."),
        T("An issue you opened is worth 0.25.", "قضية فتحتها تساوي 0.25."),
        T("A commit is worth 0.1.", "الإيداع يساوي 0.1."),
      ],
    },
    {
      head: T("Your score", "درجتك"),
      items: [
        T("The page shows the formula, then Your score as a number.", "تعرض الصفحة المعادلة، ثم «درجتك» رقماً."),
        T("Ledger points count all time. The rest is the year chosen in What you did.", "نقاط السجلّ إجمالية. والباقي للسنة المختارة في «ما فعلته»."),
      ],
    },
    {
      head: T("Good to know", "للعلم"),
      items: [
        T("The weights are one list in the app's config. Anyone can read them, and changing them is a public change.", "الأوزان قائمة واحدة في إعدادات التطبيق. يقرؤها الجميع، وتغييرها تغيير علني."),
        T("A task counts when its issue carries a rate and a named person closes it as completed.", "تُحتسب المهمة حين تحمل نقاطها قبل البدء ويغلقها شخص مسمّى على أنها مكتملة."),
      ],
    },
  ],
}

const OWED_PAGE: Page = {
  id: "wallet-owed",
  parent: "wallet",
  title: T("What you are owed", "ما تستحقه"),
  lead: T("Your share is your points over everyone's points, times the pool.", "حصتك هي نقاطك على نقاط الجميع، مضروبة في المال."),
  blocks: [
    {
      head: T("What you see", "ما تراه"),
      items: [
        T("A table with a row for This sprint (when one is running), This month and All time.", "جدول فيه صف لـ«هذه الدورة» (حين تكون هناك دورة جارية) و«هذا الشهر» و«الإجمالي»."),
        T("Each row shows Your share and the Pool.", "يعرض كل صف «حصتك» و«المال»."),
        T("Below it, a table of everyone's points, by Name.", "وتحته جدول بنقاط الجميع، مرتبة بحسب «الاسم»."),
      ],
    },
    {
      head: T("Good to know", "للعلم"),
      items: [
        T("The company sets the pool. Until it does, the pool reads: pool set by the company, and no one is shown an invented amount.", "تحدّد الشركة المال. وإلى أن تفعل يظهر «المال تحدّده الشركة» ولا يُعرض لأحد مبلغ مختلق."),
        T("A point is a share of the money, never a fixed price.", "النقطة حصة من المال، وليست سعراً ثابتاً."),
        T("The same points table opens on its own at the Points view.", "ويُفتح جدول النقاط نفسه وحده في عرض «النقاط»."),
      ],
    },
  ],
}

const LEDGER_PAGE: Page = {
  id: "wallet-ledger",
  parent: "wallet",
  title: T("The ledger", "السجلّ"),
  lead: T("Every closed task is a line, chained so that no line can be changed quietly.", "كل مهمة مغلقة سطر، مسلسل بحيث لا يمكن تغيير سطر بصمت."),
  blocks: [
    {
      head: T("What you do here", "ما تفعله هنا"),
      items: [
        T("Read the lines: number, Task, Person, Points and Hash.", "اقرأ الأسطر: الرقم و«المهمة» و«الشخص» و«النقاط» و«البصمة»."),
        T("Press Verify to check the chain yourself. You see that all lines match, with the head, or the line where the chain breaks.", "اضغط «تحقّق» لتفحص السلسلة بنفسك. ترى أن كل الأسطر متطابقة مع الرأس، أو السطر الذي تنكسر عنده السلسلة."),
        T("Compare the head with a teammate's: the same head means the same ledger.", "قارن الرأس برأس زميل: الرأس نفسه يعني السجلّ نفسه."),
      ],
    },
    {
      head: T("How the chain works", "كيف تعمل السلسلة"),
      items: [
        T("Each line's hash is sha256(previous hash + the line).", "بصمة كل سطر هي sha256(بصمة السابق + السطر)."),
        T("Changing one line breaks every line after it.", "تغيير سطر واحد يكسر كل ما بعده."),
      ],
    },
    {
      head: T("Good to know", "للعلم"),
      items: [
        T("It is a hash chain kept on this computer, not a blockchain.", "هي سلسلة بصمات محفوظة على هذا الجهاز، وليست بلوكتشين."),
        T("With no closed tasks the ledger is empty.", "إن لم تُغلق مهام فالسجلّ فارغ."),
      ],
    },
  ],
}

const FAIR_PAGE: Page = {
  id: "wallet-fair",
  parent: "wallet",
  title: T("Fairness", "العدالة"),
  lead: T("Four rules that keep the money fair and the rules in the open.", "أربع قواعد تبقي المال عادلاً والقواعد في العلن."),
  blocks: [
    {
      head: T("The four rules", "القواعد الأربع"),
      items: [
        T("Who decides: the company sets the pool and the rate of a task before the work starts. A person cannot raise their own rate.", "من يقرّر: تحدّد الشركة المال ونقاط المهمة قبل بدء العمل. لا يرفع أحد نقاطه بنفسه."),
        T("How disputes go: open an issue on the task. The reply is on GitHub, in writing, with the reason. A fix is a new line in the ledger, never an edit to an old one.", "كيف تُحَلّ الخلافات: افتح قضية على المهمة. الردّ يكون على GitHub مكتوباً مع السبب. والتصحيح سطر جديد في السجلّ، لا تعديل لسطر قديم."),
        T("Everything is visible: points, weights, pool and ledger are open to every member. What you can see about someone else is what they can see about you.", "كل شيء مرئي: النقاط والأوزان والمال والسجلّ مفتوحة لكل عضو. ما تراه عن غيرك يراه غيرك عنك."),
        T("No surprises: a rule changes only in the open, and only for work that starts after the change.", "بلا مفاجآت: لا تتغيّر قاعدة إلا علناً، ولا تسري إلا على عمل يبدأ بعد التغيير."),
      ],
    },
  ],
}

export const WALLET: Page[] = [WALLET_PAGE, DID_PAGE, SCORED_PAGE, OWED_PAGE, LEDGER_PAGE, FAIR_PAGE]
