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

/** The money to share, per window. The company sets it; until then it is 0 and no one is owed an invented number. */
export const POOL = { sprint: 0, month: 0, all: 0, currency: "" } as const

/** The graph's palette (GitHub's greens), local to the wallet; dark mode lifts the empty cell. */
export const LEVEL_COLORS = ["var(--wallet-level-0, #ebedf0)", "#9be9a8", "#40c463", "#30a14e", "#216e39"] as const

export const SECTIONS = ["did", "scored", "owed", "ledger", "fair"] as const
export type SectionId = (typeof SECTIONS)[number]

export const copy = {
  title: { en: "Wallet", ar: "المحفظة" },
  index: { en: "Index", ar: "الفهرس" },
  intro: {
    en: "Money, offers and compensation, in the open: what you did, how it is scored, what you are owed, and a ledger anyone can check.",
    ar: "المال والعروض والتعويض في العلن: ما فعلته، وكيف يُحتسب، وما يستحقه كل واحد، وسجلّ يستطيع أي شخص أن يتحقق منه.",
  },
  sections: {
    did: { en: "What you did", ar: "ما فعلته" },
    scored: { en: "How it is scored", ar: "كيف يُحتسب" },
    owed: { en: "What you are owed", ar: "ما تستحقه" },
    ledger: { en: "The ledger", ar: "السجلّ" },
    fair: { en: "Fairness", ar: "العدالة" },
  },
  // did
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
    en: "Ledger points are all time. The rest is the year chosen in the graph. The weights are one list in the app's config: anyone can read them, and changing them is a public change.",
    ar: "نقاط السجلّ إجمالية. والباقي للسنة المختارة في الرسم. الأوزان قائمة واحدة في إعدادات التطبيق: يقرؤها الجميع، وتغييرها تغيير علني.",
  },
  yourScore: { en: "Your score", ar: "درجتك" },
  // owed
  sprint: { en: "This sprint", ar: "هذه الدورة" },
  month: { en: "This month", ar: "هذا الشهر" },
  all: { en: "All time", ar: "الإجمالي" },
  person: { en: "Name", ar: "الاسم" },
  yourShare: { en: "Your share", ar: "حصتك" },
  poolLabel: { en: "Pool", ar: "المال" },
  poolUnset: { en: "pool set by the company", ar: "المال تحدّده الشركة" },
  shareFormula: { en: "Your share = your points ÷ everyone's points × the pool.", ar: "حصتك = نقاطك ÷ نقاط الجميع × المال." },
  shareNote: { en: "A point is a share of the money, never a fixed price.", ar: "النقطة حصة من المال، وليست سعراً ثابتاً." },
  countNote: {
    en: "A task counts when its issue carries a rate and a named person closes it as completed.",
    ar: "تُحتسب المهمة حين تحمل نقاطها قبل البدء ويغلقها شخص مسمّى على أنها مكتملة.",
  },
  pointsFailed: { en: "Could not read the points.", ar: "تعذّرت قراءة النقاط." },
  pointsNone: { en: "No one has points yet.", ar: "لا نقاط لأحد بعد." },
  // ledger
  ledgerIntro: {
    en: "Every closed task is a line. Each line's hash is sha256(previous hash + the line), so changing one line breaks every line after it.",
    ar: "كل مهمة مغلقة سطر. وبصمة كل سطر هي sha256(بصمة السابق + السطر)، فتغيير سطر واحد يكسر كل ما بعده.",
  },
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
  // fair
  principles: {
    en: [
      ["Who decides", "The company sets the pool and the rate of a task before the work starts. A person cannot raise their own rate."],
      ["How disputes go", "Open an issue on the task. The reply is on GitHub, in writing, with the reason. A fix is a new line in the ledger, never an edit to an old one."],
      ["Everything is visible", "Points, weights, pool and ledger are open to every member. What you can see about someone else is what they can see about you."],
      ["No surprises", "A rule changes only in the open, and only for work that starts after the change."],
    ],
    ar: [
      ["من يقرّر", "تحدّد الشركة المال ونقاط المهمة قبل بدء العمل. لا يرفع أحد نقاطه بنفسه."],
      ["كيف تُحَلّ الخلافات", "افتح قضية على المهمة. الردّ يكون على GitHub مكتوباً مع السبب. والتصحيح سطر جديد في السجلّ، لا تعديل لسطر قديم."],
      ["كل شيء مرئي", "النقاط والأوزان والمال والسجلّ مفتوحة لكل عضو. ما تراه عن غيرك يراه غيرك عنك."],
      ["بلا مفاجآت", "لا تتغيّر قاعدة إلا علناً، ولا تسري إلا على عمل يبدأ بعد التغيير."],
    ],
  },
} as const
