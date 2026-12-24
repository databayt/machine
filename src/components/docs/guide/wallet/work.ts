// docs/guide/wallet/work — the Work folder: how every work is recorded, then the three pages that read the record. The weights are the ones
// mathematics/config.ts holds. `live` names a widget the Wallet screen draws there (mathematics/); Docs leaves it out.
import type { Page } from "../../config.ts"
import { B, C, S, T } from "../../stations/helpers.ts"

const WORK_PAGE: Page = {
  id: "wallet-work",
  parent: "wallet",
  title: T("Work", "العمل"),
  heading: T("Every work has an issue", "لكل عمل قضية"),
  lead: T(
    "Technical or not, each piece of work is a GitHub issue. A call, a sale, a design and a fix are recorded the same way, so the points each person deserves can be read, not guessed.",
    "تقنياً كان أم لا، كل عمل قضية على GitHub. المكالمة والبيعة والتصميم والإصلاح تُسجَّل بالطريقة نفسها، فتُقرأ النقاط التي يستحقها كل شخص ولا تُخمَّن.",
  ),
  blocks: [
    {
      head: T("Inside Work", "داخل العمل"),
      cards: [
        C("wallet-did", "Activity", "Your GitHub year, drawn as a grid.", "سنتك على GitHub مرسومة كشبكة."),
        C("wallet-scored", "Gauge", "The formula and its weights.", "المعادلة وأوزانها."),
        C("wallet-ledger", "Link", "Every closed task, chained and checkable.", "كل مهمة مغلقة، مسلسلة وقابلة للفحص."),
      ],
    },
    {
      head: T("What is recorded", "ما الذي يُسجَّل"),
      flow: [
        S("start", "Someone has work to do", "عند أحدهم عمل"),
        S("step", "It becomes an issue with its points, before the work starts", "يصير قضية تحمل نقاطها قبل أن يبدأ العمل"),
        S("ask", "Is it technical?", "هل هو تقني؟", undefined, undefined, [
          B("yes", "نعم", [S("step", "The proof is a commit, a link or a screenshot", "الدليل إيداع أو رابط أو لقطة شاشة")]),
          B("no", "لا", [S("step", "The proof is a note, a file, a signed paper or a reply", "الدليل ملاحظة أو ملف أو ورقة موقّعة أو ردّ")]),
        ]),
        S("step", "The work is accepted and the issue closes", "يُقبل العمل وتُغلق القضية"),
        S("end", "The points are written in the ledger", "تُكتب النقاط في السجلّ"),
      ],
    },
  ],
}

const DID_PAGE: Page = {
  id: "wallet-did",
  parent: "wallet-work",
  title: T("Activity", "النشاط"),
  lead: T("Your GitHub contributions, drawn as a year.", "مساهماتك على GitHub مرسومة كسنة."),
  blocks: [
    {
      head: T("From GitHub to your grid", "من GitHub إلى شبكتك"),
      flow: [
        S("start", "You open Activity", "تفتح «النشاط»"),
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
    { head: T("Your year", "سنتك"), live: "graph" },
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
  parent: "wallet-work",
  title: T("Scoring", "الاحتساب"),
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
    { head: T("Your score now", "درجتك الآن"), live: "score" },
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
        T("Only ledger points become KunCoin and share money. The activity part shows how busy a year was.", "نقاط السجلّ وحدها تصير كن كوين وتُقسم بها الأموال. أما جزء النشاط فيبيّن كم كانت السنة حافلة."),
        T("The weights are one list in the app's config. Anyone can read them, and changing them is a public change.", "الأوزان قائمة واحدة في إعدادات التطبيق. يقرؤها الجميع، وتغييرها تغيير علني."),
      ],
    },
  ],
}

const LEDGER_PAGE: Page = {
  id: "wallet-ledger",
  parent: "wallet-work",
  title: T("Ledger", "السجل"),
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
    { head: T("Check it yourself", "تحقّق بنفسك"), live: "verify" },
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

export const WORK: Page[] = [WORK_PAGE, DID_PAGE, SCORED_PAGE, LEDGER_PAGE]
