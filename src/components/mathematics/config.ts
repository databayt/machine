// mathematics — every string and the one place the money rules live. Edit WEIGHTS and POOL here; nothing else holds a number.

/** How a score is made. One point of the ledger is 1; activity counts as GitHub counts it (see the graph's note). */
export const WEIGHTS = {
  /** One ledger point: an issue you closed, at the rate it carried before it started. */
  point: 1,
  /** A pull request review you wrote. */
  review: 0.5,
  /** A pull request you opened. */
  pullRequest: 0.5,
  /** An issue you opened. */
  issue: 0.25,
  /** A commit on a default branch with your linked email. */
  commit: 0.1,
} as const

/** The money left above every salary, per window. The company sets it; until then it is 0 and no one is owed an invented number. */
export const POOL = { sprint: 0, month: 0, all: 0, currency: "" } as const

/** The graph's palette (GitHub's greens), local to the wallet; dark mode lifts the empty cell. */
export const LEVEL_COLORS = ["var(--wallet-level-0, #ebedf0)", "#9be9a8", "#40c463", "#30a14e", "#216e39"] as const

/** Fills `{name}` places in a string. */
export const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""))

export const copy = {
  title: { en: "Wallet", ar: "المحفظة" },
  // did
  graphLabel: { en: "What you did", ar: "ما فعلته" },
  year: { en: "Year", ar: "السنة" },
  total: { en: "contributions in", ar: "مساهمة في" },
  commits: { en: "Commits", ar: "الإيداعات" },
  issues: { en: "Issues opened", ar: "قضايا فتحتها" },
  pulls: { en: "Pull requests", ar: "طلبات الدمج" },
  reviews: { en: "Reviews", ar: "المراجعات" },
  less: { en: "Less", ar: "أقل" },
  more: { en: "More", ar: "أكثر" },
  none: { en: "No contributions", ar: "لا مساهمات" },
  loading: { en: "Loading…", ar: "جارٍ التحميل…" },
  signIn: { en: "Sign in to GitHub to see your graph: run gh auth login in the Terminal.", ar: "سجّل الدخول إلى GitHub لترى رسمك: شغّل gh auth login في الطرفية." },
  noGh: { en: "GitHub's command line (gh) is not installed. Install it from Health, then sign in.", ar: "أداة GitHub (gh) غير مثبّتة. ثبّتها من الصحة ثم سجّل الدخول." },
  failed: { en: "Could not read your contributions.", ar: "تعذّرت قراءة مساهماتك." },
  perRepo: { en: "Commits in databayt repos", ar: "الإيداعات في مستودعات databayt" },
  rules: {
    en: "GitHub's own counting: commits count on the default branch with an email linked to your account; issues and pull requests count when opened; reviews count when submitted.",
    ar: "العدّ كما يعدّه GitHub: الإيداع يُحتسب على الفرع الافتراضي ببريد مرتبط بحسابك؛ والقضايا وطلبات الدمج عند فتحها؛ والمراجعات عند إرسالها.",
  },
  // scored
  formula: { en: "Score = ledger points × {point} + reviews × {review} + pull requests × {pr} + issues opened × {issue} + commits × {commit}", ar: "الدرجة = نقاط السجلّ × {point} + المراجعات × {review} + طلبات الدمج × {pr} + القضايا المفتوحة × {issue} + الإيداعات × {commit}" },
  scoredNote: {
    en: "Ledger points are all time. The rest is the year picked on your grid.",
    ar: "نقاط السجلّ إجمالية. والباقي للسنة المختارة في شبكتك.",
  },
  yourScore: { en: "Your score", ar: "درجتك" },
  // owed
  sprint: { en: "This sprint", ar: "هذه الدورة" },
  month: { en: "This month", ar: "هذا الشهر" },
  all: { en: "All time", ar: "الإجمالي" },
  yourShare: { en: "Your share", ar: "حصتك" },
  poolLabel: { en: "Left above salaries", ar: "ما تبقّى فوق الرواتب" },
  poolUnset: { en: "nothing yet", ar: "لا شيء بعد" },
  shareFormula: { en: "Above every salary: your share = your points ÷ everyone's points × what is left.", ar: "فوق كل الرواتب: حصتك = نقاطك ÷ نقاط الجميع × ما تبقّى." },
  // ledger
  verify: { en: "Verify", ar: "تحقّق" },
  verifying: { en: "Checking…", ar: "جارٍ التحقق…" },
  okLine: { en: "All {n} lines match. Head:", ar: "كل الأسطر ({n}) متطابقة. الرأس:" },
  badLine: { en: "Line {n} does not match: the chain is broken there.", ar: "السطر {n} لا يطابق: السلسلة مكسورة عنده." },
  headNote: { en: "Compare the head with a teammate's: the same head means the same ledger.", ar: "قارن الرأس برأس زميل: الرأس نفسه يعني السجلّ نفسه." },
  colN: { en: "#", ar: "#" },
  colIssue: { en: "Task", ar: "المهمة" },
  colWho: { en: "Person", ar: "الشخص" },
  colPoints: { en: "Points", ar: "النقاط" },
  colHash: { en: "Hash", ar: "البصمة" },
  noLedger: { en: "The ledger is empty.", ar: "السجلّ فارغ." },
  // rounds: a try-it with made-up people; salaries are private and are never read here
  madeUp: { en: "Made-up salaries", ar: "رواتب افتراضية" },
  monthMoney: { en: "Month's money", ar: "مال الشهر" },
  salaryMet: { en: "Salary met", ar: "اكتمل الراتب" },
  paidOf: { en: "{name}: {paid} of {salary}", ar: "{name}: {paid} من {salary}" },
  above: { en: "{n} is left above every salary and is shared by KunCoin.", ar: "يتبقّى {n} فوق كل الرواتب، ويُقسَم حسب كن كوين." },
} as const
