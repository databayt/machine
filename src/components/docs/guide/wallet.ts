// docs/guide/wallet — the Wallet folder (route /mathematics): its five sections, one page each, in the order of mathematics/config.ts SECTIONS.
// Weights and rules are the ones mathematics/config.ts holds; the pool is set by the company and shown as unset until it is.
import type { Page } from "../config.ts"
import { B, C, S, T } from "../stations/helpers.ts"

const WALLET_PAGE: Page = {
  id: "wallet",
  title: T("Wallet", "المحفظة"),
  lead: T("Money and credit in the open: what you did, how it is scored, what you are owed, and a ledger anyone can check.", "المال والتقدير في العلن: ما فعلته، وكيف يُحتسب، وما تستحقه، وسجلّ يستطيع أي شخص أن يتحقق منه."),
  blocks: [
    {
      head: T("Inside Wallet", "داخل المحفظة"),
      cards: [
        C("wallet-did", "Activity", "Your GitHub year, drawn as a grid.", "سنتك على GitHub مرسومة كشبكة."),
        C("wallet-scored", "Gauge", "The formula and its weights.", "المعادلة وأوزانها."),
        C("wallet-owed", "HandCoins", "Your share of the money.", "حصتك من المال."),
        C("wallet-ledger", "Link", "Every closed task, chained and checkable.", "كل مهمة مغلقة، مسلسلة وقابلة للفحص."),
        C("wallet-fair", "Scale", "Who decides, disputes and what is visible.", "من يقرّر والخلافات وما هو مرئي."),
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
      head: T("From GitHub to your grid", "من GitHub إلى شبكتك"),
      flow: [
        S("start", "You open What you did", "تفتح «ما فعلته»"),
        S("ask", "Is GitHub ready on this computer?", "هل GitHub جاهز على هذا الحاسوب؟", undefined, undefined, [
          B("yes", "نعم", [
            S("step", "Your year is drawn as a grid, from Less to More", "تُرسم سنتك كشبكة، من «أقل» إلى «أكثر»"),
            S("step", "Under it: Commits, Issues opened, Pull requests and Reviews", "تحتها: «الإيداعات» و«قضايا فتحتها» و«طلبات الدمج» و«المراجعات»"),
            S("end", "Press another year to see it instead", "اضغط سنة أخرى لتراها بدلها"),
          ]),
          B("not signed in", "غير مسجّل الدخول", [S("fail", "An empty grid and a hint: run gh auth login in the Terminal", "شبكة فارغة وتلميح: شغّل gh auth login في الطرفية")]),
          B("not installed", "غير مثبّت", [S("fail", "An empty grid and a hint: install GitHub's tool from Health", "شبكة فارغة وتلميح: ثبّت أداة GitHub من الصحة")]),
        ]),
      ],
    },
    {
      head: T("How it is counted", "كيف يُعدّ"),
      items: [
        T("It is GitHub's own counting. A commit counts on the default branch, with an email linked to your account.", "العدّ كما يعدّه GitHub. الإيداع يُحتسب على الفرع الافتراضي ببريد مرتبط بحسابك."),
        T("Issues and pull requests count when opened. Reviews count when submitted.", "القضايا وطلبات الدمج تُحتسب عند فتحها. والمراجعات عند إرسالها."),
        T("Your commits in databayt repos are listed too.", "تُعرض أيضاً إيداعاتك في مستودعات databayt."),
      ],
    },
    {
      head: T("Good to know", "للعلم"),
      items: [T("Without GitHub you never see made-up days.", "دون GitHub لا ترى أياماً مختلقة أبداً.")],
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
      head: T("From a task to your score", "من المهمة إلى درجتك"),
      flow: [
        S("start", "An issue carries its points before the work starts", "تحمل القضية نقاطها قبل أن يبدأ العمل"),
        S("step", "A named person closes it as completed: it counts", "يغلقها شخص مسمّى على أنها مكتملة: فتُحتسب"),
        S("step", "Ledger points count all time, activity counts the chosen year", "نقاط السجلّ إجمالية، والنشاط للسنة المختارة"),
        S("step", "Each count is multiplied by its weight and all are added", "يُضرب كل عدد في وزنه وتُجمع كلها"),
        S("end", "The page shows the formula, then Your score as a number", "تعرض الصفحة المعادلة ثم «درجتك» رقماً"),
      ],
    },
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
      head: T("Good to know", "للعلم"),
      items: [
        T("The weights are one list in the app's config. Anyone can read them, and changing them is a public change.", "الأوزان قائمة واحدة في إعدادات التطبيق. يقرؤها الجميع، وتغييرها تغيير علني."),
      ],
    },
  ],
}

const OWED_PAGE: Page = {
  id: "wallet-owed",
  parent: "wallet",
  title: T("Your share", "ما تستحقه"),
    heading: T("What you are owed", "ما تستحقه"),
  lead: T("Your share is your points over everyone's points, times the pool.", "حصتك هي نقاطك على نقاط الجميع، مضروبة في المال."),
  blocks: [
    {
      head: T("From points to money", "من النقاط إلى المال"),
      flow: [
        S("start", "Points are read for this sprint (if one runs), this month and all time", "تُقرأ النقاط لهذه الدورة (إن وُجدت دورة جارية) ولهذا الشهر وللإجمالي"),
        S("step", "Your share is your points over everyone's points", "حصتك هي نقاطك على نقاط الجميع"),
        S("ask", "Has the company set the pool for that row?", "هل حدّدت الشركة المال لهذا الصف؟", undefined, undefined, [
          B("no", "لا", [S("end", "The row shows your share and “pool set by the company”", "يعرض الصف حصتك و«المال تحدّده الشركة»")]),
          B("yes", "نعم", [S("end", "The row also shows what you are owed: your share times the pool", "يعرض الصف أيضاً ما تستحقه: حصتك مضروبة في المال")]),
        ]),
      ],
    },
    {
      head: T("What you see", "ما تراه"),
      items: [
        T("Each row shows Your share and the Pool.", "يعرض كل صف «حصتك» و«المال»."),
        T("Below it, a table of everyone's points, by Name.", "وتحته جدول بنقاط الجميع، مرتبة بحسب «الاسم»."),
      ],
    },
    {
      head: T("Good to know", "للعلم"),
      items: [
        T("No one is shown an invented amount: until the company sets the pool, there is only a share.", "لا يُعرض لأحد مبلغ مختلق: وإلى أن تحدّد الشركة المال لا تظهر إلا الحصة."),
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
      head: T("How the chain is made and checked", "كيف تُبنى السلسلة وتُفحص"),
      flow: [
        S("start", "A task is closed: each person's points on it become a line", "تُغلق مهمة: فتصير نقاط كل شخص عليها سطراً"),
        S("step", "A line holds the number, the task, the person and the points", "يحمل السطر رقمه والمهمة والشخص والنقاط"),
        S("step", "Its hash is made from the line and the hash before it", "تُصنع بصمته من السطر وبصمة السطر الذي قبله"),
        S("step", "You press Verify: every hash is made again from the top", "تضغط «تحقّق»: فتُصنع كل البصمات من جديد من الأعلى"),
        S("ask", "Does every line match?", "هل كل الأسطر متطابقة؟", undefined, undefined, [
          B("yes", "نعم", [S("end", "You see that all lines match, with the head", "ترى أن كل الأسطر متطابقة، مع الرأس")]),
          B("no", "لا", [S("fail", "You see the line where the chain breaks", "ترى السطر الذي تنكسر عنده السلسلة")]),
        ]),
      ],
    },
    {
      head: T("Reading the ledger", "قراءة السجلّ"),
      items: [
        T("The columns are the number, Task, Person, Points and Hash.", "الأعمدة هي الرقم و«المهمة» و«الشخص» و«النقاط» و«البصمة»."),
        T("Compare the head with a teammate's: the same head means the same ledger.", "قارن الرأس برأس زميل: الرأس نفسه يعني السجلّ نفسه."),
      ],
    },
    {
      head: T("How the chain works", "كيف تعمل السلسلة"),
      items: [
        T("Each line's hash is sha256(previous hash + the line). The first line starts from zeros.", "بصمة كل سطر هي sha256(بصمة السابق + السطر). والسطر الأول يبدأ من أصفار."),
        T("Changing one line breaks every line after it.", "تغيير سطر واحد يكسر كل ما بعده."),
      ],
    },
    {
      head: T("Good to know", "للعلم"),
      items: [
        T("The chain is built on this computer from the points, in the same order everywhere. It is a hash chain, not a blockchain.", "تُبنى السلسلة على هذا الجهاز من النقاط، وبالترتيب نفسه في كل مكان. وهي سلسلة بصمات، وليست بلوكتشين."),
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
      head: T("The rules, step by step", "القواعد خطوة خطوة"),
      flow: [
        S("start", "A task is planned", "تُخطَّط مهمة"),
        S("step", "The company sets the pool and the task's points first", "تحدّد الشركة المال ونقاط المهمة أولاً"),
        S("step", "Points, weights, pool and ledger are open to every member", "النقاط والأوزان والمال والسجلّ مفتوحة لكل عضو"),
        S("step", "A rule changes only in the open, for later work only", "لا تتغيّر قاعدة إلا علناً، ولعمل لاحق فقط"),
        S("ask", "Do you disagree with a result?", "هل تختلف مع نتيجة؟", undefined, undefined, [
          B("no", "لا", [S("end", "Nothing more to do", "لا شيء آخر تفعله")]),
          B("yes", "نعم", [
            S("step", "Open an issue on the task", "افتح قضية على المهمة"),
            S("step", "The reply is on GitHub, in writing, with the reason", "الردّ على GitHub مكتوباً مع السبب"),
            S("end", "A fix is a new ledger line, never an edit to an old one", "التصحيح سطر جديد في السجلّ، لا تعديل لسطر قديم"),
          ]),
        ]),
      ],
    },
    {
      head: T("Good to know", "للعلم"),
      items: [
        T("The company sets the rate of a task before the work starts. A person cannot raise their own rate.", "تحدّد الشركة نقاط المهمة قبل بدء العمل. لا يرفع أحد نقاطه بنفسه."),
        T("What you can see about someone else is what they can see about you.", "ما تراه عن غيرك يراه غيرك عنك."),
      ],
    },
  ],
}

export const WALLET: Page[] = [WALLET_PAGE, DID_PAGE, SCORED_PAGE, OWED_PAGE, LEDGER_PAGE, FAIR_PAGE]
