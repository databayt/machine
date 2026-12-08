// docs/order — pure data for the "Orderchain" page (no React, no IPC): the seven stations, the shape of the company, how it
// becomes context, the first message worked through, delegation (Gabriel's plan) and the channels one box reaches. Plain relative imports with extensions so `node --test` runs it. Every user-facing string is { en, ar }.

export interface T {
  en: string
  ar: string
}

// ---- the chain ----

/** Every station reads the same way: what it is for in one line, then three short points. */
export const STATIONS: { id: string; name: T; note: T; points: T[] }[] = [
  {
    id: "doors",
    name: { en: "Doors", ar: "الأبواب" },
    note: { en: "Where a request comes in.", ar: "من هنا يدخل الطلب." },
    points: [
      { en: "Chat or the terminal", ar: "المحادثة أو الطرفية" },
      { en: "WhatsApp or Slack", ar: "WhatsApp أو Slack" },
      { en: "GitHub issues and cron jobs", ar: "قضايا GitHub والمهام المجدولة" },
    ],
  },
  {
    id: "gate",
    name: { en: "Gate", ar: "البوابة" },
    note: { en: "Finds the right department.", ar: "تجد القسم المناسب." },
    points: [
      { en: "Fixes the typos", ar: "تصحح الأخطاء الإملائية" },
      { en: "Scores every word", ar: "تحسب نقاط كل كلمة" },
      { en: "Picks the formula", ar: "تختار الصيغة" },
    ],
  },
  {
    id: "prompt",
    name: { en: "Prompt", ar: "الطلب" },
    note: { en: "Writes a clear brief.", ar: "يكتب طلباً واضحاً." },
    points: [
      { en: "The goal and the context", ar: "الهدف والسياق" },
      { en: "What is still missing", ar: "ما لا يزال ناقصاً" },
      { en: "What done looks like", ar: "متى يكتمل العمل" },
    ],
  },
  {
    id: "jibril",
    name: { en: "Gabriel", ar: "جبريل" },
    note: { en: "Splits the big requests.", ar: "يقسّم الطلبات الكبيرة." },
    points: [
      { en: "Reads what the gate left open", ar: "يقرأ ما تركته البوابة مفتوحاً" },
      { en: "Puts the steps in order", ar: "يرتّب الخطوات" },
      { en: "Asks before it spends or posts", ar: "يستأذن قبل الإنفاق أو النشر" },
    ],
  },
  {
    id: "department",
    name: { en: "Department", ar: "القسم" },
    note: { en: "Does the work.", ar: "ينجز العمل." },
    points: [
      { en: "Its lead agent runs each step", ar: "وكيله القائد ينفّذ كل خطوة" },
      { en: "Only in its own repos", ar: "داخل مستودعاته فقط" },
      { en: "By its own rules", ar: "وفق قواعده" },
    ],
  },
  {
    id: "steps",
    name: { en: "Steps", ar: "الخطوات" },
    note: { en: "Tracks every piece.", ar: "تتابع كل جزء." },
    points: [
      { en: "One GitHub issue per step", ar: "قضية على GitHub لكل خطوة" },
      { en: "A commit, link or screenshot", ar: "إيداع أو رابط أو لقطة شاشة" },
      { en: "No proof, no close", ar: "لا تُغلق بلا دليل" },
    ],
  },
  {
    id: "ledger",
    name: { en: "Ledger", ar: "السجل" },
    note: { en: "Closes the loop.", ar: "يغلق الحلقة." },
    points: [
      { en: "Accepts the work", ar: "يقبل العمل" },
      { en: "Scores it", ar: "يقيّمه" },
      { en: "Teaches the gate new words", ar: "يعلّم البوابة كلمات جديدة" },
    ],
  },
]

// ---- the gate ----

export const RULES: { n: string; text: T }[] = [
  { n: "3", text: { en: "a keyword or a formula trigger", ar: "كلمة مفتاحية أو عبارة تشغيل صيغة" } },
  { n: "2", text: { en: "a skill or agent name", ar: "اسم مهارة أو وكيل" } },
  { n: "1", text: { en: "a repo name", ar: "اسم مستودع" } },
  { n: "≥2 · +1", text: { en: "to pick: a score of 2, a lead of 1", ar: "للاختيار: 2 نقطة وتقدّم بنقطة" } },
]

export const DEPT_IDS = ["tech", "sales", "marketing", "video", "image", "support", "business", "rnd"] as const

// ---- Gabriel's plan ----

export type Lane = "research" | "free" | "build" | "mechanical"

export interface Step {
  id: number
  title: T
  dept: string
  lane: Lane
  dep: number[]
  /** Waits for the owner's yes (the red step). */
  owner?: boolean
}

export const ASK: T = {
  en: "Add a Ramadan discount banner to the hogwarts pricing page, announce it on social, and tell the sales team.",
  ar: "أضف لافتة خصم رمضان إلى صفحة أسعار هوغورتس، وأعلنها على وسائل التواصل، وأخبر فريق المبيعات.",
}

export const STEPS: Step[] = [
  { id: 1, title: { en: "Discount terms for your approval", ar: "شروط الخصم لموافقتك" }, dept: "sales / deals", lane: "research", dep: [] },
  { id: 2, title: { en: "Banner copy in Arabic and English", ar: "نص اللافتة بالعربية والإنجليزية" }, dept: "marketing / copywriting", lane: "free", dep: [1] },
  { id: 3, title: { en: "Banner on the pricing page", ar: "اللافتة في صفحة الأسعار" }, dept: "tech / web", lane: "build", dep: [2] },
  { id: 4, title: { en: "Social post draft", ar: "مسودة منشور التواصل" }, dept: "marketing", lane: "free", dep: [2] },
  { id: 5, title: { en: "Announcement visual", ar: "صورة الإعلان" }, dept: "image / graphics", lane: "build", dep: [2] },
  { id: 6, title: { en: "Draft approved", ar: "اعتماد المسودة" }, dept: "marketing", lane: "mechanical", dep: [4, 5] },
  { id: 8, title: { en: "Brief the sales team", ar: "إحاطة فريق المبيعات" }, dept: "business / coordination", lane: "free", dep: [1, 3] },
  { id: 7, title: { en: "Publish: waits for your yes", ar: "النشر: ينتظر موافقتك" }, dept: "marketing", lane: "mechanical", dep: [3, 6], owner: true },
]

export const LANES: { id: Lane | "owner"; label: T }[] = [
  { id: "research", label: { en: "research", ar: "بحث" } },
  { id: "free", label: { en: "free (OmniRoute, $0)", ar: "مجاني (OmniRoute، 0$)" } },
  { id: "build", label: { en: "build (Sonnet)", ar: "بناء (Sonnet)" } },
  { id: "mechanical", label: { en: "mechanical (Haiku)", ar: "آلي (Haiku)" } },
  { id: "owner", label: { en: "waits for you", ar: "ينتظرك" } },
]

/** A step's column: 0 when it needs nothing, else one past its deepest dependency. */
export function depthOf(steps: Step[]): Map<number, number> {
  const byId = new Map(steps.map((s) => [s.id, s]))
  const depth = new Map<number, number>()
  const walk = (id: number, seen: number[]): number => {
    const known = depth.get(id)
    if (known !== undefined) return known
    if (seen.includes(id)) throw new Error(`a loop through step ${id}`)
    const s = byId.get(id)
    if (!s) throw new Error(`step ${id} does not exist`)
    const d = s.dep.length ? 1 + Math.max(...s.dep.map((x) => walk(x, [...seen, id]))) : 0
    depth.set(id, d)
    return d
  }
  for (const s of steps) walk(s.id, [])
  return depth
}

/** The steps grouped by column, in plan order inside each. */
export function columnsOf(steps: Step[]): Step[][] {
  const depth = depthOf(steps)
  const cols: Step[][] = []
  for (const s of steps) (cols[depth.get(s.id) ?? 0] ??= []).push(s)
  return cols
}

// ---- the shape of the company ----

/** The repos a department's pack may touch, as written in kun/departments/<dept>/pack.json `repos`. */
export const DEPT_REPOS: Record<(typeof DEPT_IDS)[number], string[]> = {
  tech: ["kun", "hogwarts", "codebase", "mkan"],
  sales: ["kun", "hogwarts", "mkan"],
  marketing: ["kun", "hogwarts", "mkan"],
  video: ["kun", "hogwarts", "mkan"],
  image: ["kun", "hogwarts"],
  support: ["hogwarts", "kun", "mkan"],
  business: ["kun"],
  rnd: ["kun", "catalog", "codebase"],
}

export const DEPTS: { id: (typeof DEPT_IDS)[number]; ar: string; formulas: number; subs: string[]; repos: string[] }[] = [
  { id: "tech", ar: "التقنية", formulas: 7, subs: ["web", "mobile", "infra"], repos: DEPT_REPOS.tech },
  { id: "sales", ar: "المبيعات", formulas: 14, subs: ["leads", "deals", "payments"], repos: DEPT_REPOS.sales },
  { id: "marketing", ar: "التسويق", formulas: 12, subs: ["copywriting", "translation", "relations"], repos: DEPT_REPOS.marketing },
  { id: "video", ar: "الفيديو", formulas: 38, subs: ["production", "voiceover", "edit", "capture"], repos: DEPT_REPOS.video },
  { id: "image", ar: "الصور", formulas: 3, subs: ["graphics", "screenshots"], repos: DEPT_REPOS.image },
  { id: "support", ar: "الدعم", formulas: 12, subs: ["desk", "incidents"], repos: DEPT_REPOS.support },
  { id: "business", ar: "الأعمال", formulas: 3, subs: ["vision", "coordination"], repos: DEPT_REPOS.business },
  { id: "rnd", ar: "البحث والتطوير", formulas: 3, subs: ["research", "benchmark"], repos: DEPT_REPOS.rnd },
]

/**
 * The repos the packs name, in drawing order, with their block folders from ~/.claude/kun-index.json `blocks[repo]`
 * (a block is a folder an agent can be pointed at). catalog has no entry in the index: zero, shown as such.
 */
export const REPO_BLOCKS: { repo: string; count: number; samples: string[] }[] = [
  { repo: "kun", count: 20, samples: ["graph", "jobs", "social"] },
  { repo: "hogwarts", count: 75, samples: ["admission", "attendance", "finance"] },
  { repo: "mkan", count: 33, samples: ["booking", "listings", "host"] },
  { repo: "codebase", count: 27, samples: ["atom", "table", "chatbot"] },
  { repo: "catalog", count: 0, samples: [] },
]

export const FORMULA_TOTAL = 92
export const FORMULA_MAX = 38

/** Below this width the shape is stacked and the edges are dropped (each department lists its repos instead). */
// ---- how the shape becomes context ----

export interface ContextStep {
  id: string
  name: T
  what: T
  /** The file (or folder) the step is read from. */
  from: string
  /** What it holds in the running example. */
  value: string
}

export const CONTEXT_STEPS: ContextStep[] = [
  {
    id: "profile",
    name: { en: "Profile", ar: "الملف" },
    what: { en: "What you may touch: the run menu has 8 repos, filtered by the repos your profile lists.", ar: "ما يحق لك لمسه: قائمة التشغيل فيها 8 مستودعات، تُصفّى بالمستودعات التي يذكرها ملفك." },
    from: "chat/repo_menu.rs · kun/machines/<login>.json",
    value: "repos ∋ hogwarts",
  },
  {
    id: "pack",
    name: { en: "Department › Sub", ar: "القسم › القسم الفرعي" },
    what: { en: "The pack: its keywords, formulas and skills. The sub narrows which keywords and formulas apply.", ar: "الحزمة: كلماتها المفتاحية وصيغها ومهاراتها. والقسم الفرعي يضيّق ما ينطبق من كلمات وصيغ." },
    from: "kun/departments/<dept>/pack.json",
    value: "tech › mobile",
  },
  {
    id: "repo",
    name: { en: "Repo", ar: "المستودع" },
    what: { en: "Where the run executes. A new chat opens with one preface line that says so.", ar: "المكان الذي يعمل فيه التشغيل. وتبدأ المحادثة الجديدة بسطر تمهيدي واحد يقول ذلك." },
    from: "chat/context.tsx · chat/rust.rs",
    value: "hogwarts",
  },
  {
    id: "block",
    name: { en: "Block", ar: "البلوك" },
    what: { en: "The exact folder and its docs. The last block is remembered per repo, and the block word fires the block-context hook.", ar: "المجلد المحدد ووثائقه. يُحفظ آخر بلوك لكل مستودع، وتُشغّل كلمة البلوك خطّاف block-context." },
    from: "chat/context.tsx · block-context.sh",
    value: "admission",
  },
]

export const CONTEXT_EXAMPLE = { dept: "tech", sub: "mobile", repo: "hogwarts", block: "admission", path: "src/components/school-dashboard/admission" }

/** The line `chat/rust.rs` `context_line` puts above a prompt (same words, same order). Null when there is nothing to say. */
export function contextLine(dept: string, sub: string | null, repo: string | null, block: string | null, path: string | null): string | null {
  const who = sub ? `${dept} › ${sub}` : null
  const what = repo && block ? (path ? `${repo} › ${block} block (${path})` : `${repo} › ${block} block`) : null
  const body = who && what ? `${who} · ${what}` : (who ?? what)
  return body ? `Context: ${body}` : null
}

/** The line `with_preface` adds on a new chat. */
export const prefaceLine = (repo: string, dept: string): string => `Working in ${repo} for the ${dept} department.`

// ---- the first message, computed ----

/** The standard prompt's five headings, English and Arabic (gate/pure.ts HEADINGS). */
export const PROMPT_HEADS: { en: string[]; ar: string[] } = {
  en: ["Task", "Context", "References", "Constraints", "Deliverable"],
  ar: ["المهمة", "السياق", "المراجع", "القيود", "المُخرَج"],
}

export interface PromptSection {
  /** Lines of the section: the first section is the message itself. */
  lines: T[]
}

/**
 * One real run of the gate (packs only, no learned vocabulary) for "the admission form crashes on mobile", with the
 * tech pack's default formula. order-pure.test.ts re-runs the gate and fails if any of this drifts.
 */
export const FIRST = {
  text: "the admission form crashes on mobile",
  corrected: "the admission form crashes on mobile",
  scores: { tech: 3, sales: 0, marketing: 0, video: 0, image: 0, support: 0, business: 0, rnd: 0 } as Record<string, number>,
  /** What earned the points: a word of tech's sub-department "mobile". */
  why: [{ term: "mobile", sub: "mobile", pts: 3 }],
  pick: { dept: "tech", sub: "mobile", score: 3, margin: 3 },
  /** No formula trigger matched: the pack's default route is used. */
  formula: null as string | null,
  route: "plan",
  lane: "judge",
  category: "debugging",
  missing: { en: "what fails and how it shows (error text, page, steps)", ar: "ما الذي يفشل وكيف يظهر (نص الخطأ، الصفحة، الخطوات)" },
  loose: false,
  prompt: [
    { lines: [{ en: "the admission form crashes on mobile", ar: "the admission form crashes on mobile" }] },
    {
      lines: [
        { en: "- Department: tech", ar: "- القسم: tech" },
        { en: "- Lane: plan · judge", ar: "- المسار: plan · judge" },
        { en: "- Repo: hogwarts", ar: "- المستودع: hogwarts" },
        {
          en: "- Missing: what fails and how it shows (error text, page, steps) — ask before guessing if it changes the result",
          ar: "- ناقص: ما الذي يفشل وكيف يظهر (نص الخطأ، الصفحة، الخطوات) — اسأل قبل التخمين إن غيّر ذلك النتيجة",
        },
      ],
    },
    {
      lines: [
        {
          en: "Every link the worker needs, each with what it is. A work order carries links only, never a local path.",
          ar: "كل رابط يحتاجه المنفّذ، مع بيان ما هو. أمر العمل يحمل الروابط فقط، ولا يحمل مسارًا محليًا.",
        },
      ],
    },
    {
      lines: [
        { en: "- Work directly on main: no branches, no worktrees, no PRs; commit with explicit paths and push after a green check.", ar: "- اعمل مباشرة على main: بلا فروع ولا أشجار عمل ولا طلبات دمج؛ أودِع بمسارات صريحة وادفع بعد فحص أخضر." },
        { en: "- Never force-push main, never reset a database, never touch prod data outside the agreed window.", ar: "- لا تدفع بالقوة إلى main، ولا تعِد ضبط قاعدة بيانات، ولا تلمس بيانات الإنتاج خارج الوقت المتفق عليه." },
        { en: "- A deploy is verified live (watch) before it counts as done.", ar: "- لا يُعدّ النشر منتهياً قبل التحقق منه حياً (watch)." },
        { en: "- Never print or commit a secret; read keys from the Keychain.", ar: "- لا تطبع سراً ولا تودعه؛ اقرأ المفاتيح من سلسلة المفاتيح." },
      ],
    },
    {
      lines: [
        { en: "What comes back and the check that proves it: the commit on main with Refs #N, the test or build that passed, and the live page watched after a deploy.", ar: "ما يعود والفحص الذي يثبته: الالتزام على main مع Refs #N، والاختبار أو البناء الذي نجح، والصفحة الحية بعد النشر." },
        { en: "- The root cause, with the evidence that proves it", ar: "- السبب الجذري، مع الدليل الذي يثبته" },
        { en: "- The fix, and a test that fails without it", ar: "- الإصلاح، واختبار يفشل بدونه" },
        { en: "- Done when: The failing case is reproduced before the fix and passes after it", ar: "- يكتمل حين: تُعاد الحالة الفاشلة قبل الإصلاح وتنجح بعده" },
        { en: "- Done when: Nothing else regresses: the existing tests pass", ar: "- يكتمل حين: لا يتراجع شيء آخر: تنجح الاختبارات الموجودة" },
      ],
    },
  ] as PromptSection[],
  restate: { en: "Restate this as the formula, then execute.", ar: "أعد صياغة هذا كصيغة، ثم نفّذ." } as T,
}

/** The departments' scores for the example, highest first (ties keep the pack order). */
export function rankScores(scores: Record<string, number>): [string, number][] {
  return DEPT_IDS.map((d, i) => [d, scores[d] ?? 0, i] as const)
    .sort((a, b) => b[1] - a[1] || a[2] - b[2])
    .map(([d, v]) => [d, v])
}

export const SCORE_MAX = 6

/** Bar width in percent for a score. */
export function barPct(v: number): number {
  return Math.max(0, Math.min(100, (v / SCORE_MAX) * 100))
}

/** Whether a ranked score list picks a department: the winner needs 2 points and a lead of 1 (intent/read.rs PICK_MIN_SCORE and PICK_MIN_MARGIN). */
export function picks(ranked: [string, number][], minScore = 2, minMargin = 1): string | null {
  const [top, second] = ranked
  if (!top) return null
  return top[1] >= minScore && top[1] - (second?.[1] ?? 0) >= minMargin ? top[0] : null
}

// ---- delegation, step by step ----

export interface PlanStep {
  n: number
  who: T
  /** The tool, script or agent that is called. */
  tool: string
  model: T
  note: T
}

export const PLAN_STEPS: PlanStep[] = [
  {
    n: 1,
    who: { en: "You press “Split into steps”", ar: "تضغط «قسّم إلى خطوات»" },
    tool: "gabriel plan --dry --json",
    model: { en: "Haiku front layer when a repo is chosen, else judge lane: Opus, one call", ar: "طبقة Haiku الأمامية إن اختير مستودع، وإلا مسار الحكم: Opus، نداء واحد" },
    note: { en: "Proposes the steps and their order. The rules check them either way. Nothing is opened yet.", ar: "يقترح الخطوات وترتيبها. وتفحصها القواعد في الحالتين. ولا يُفتح شيء بعد." },
  },
  {
    n: 2,
    who: { en: "Rules check the plan", ar: "القواعد تفحص الخطة" },
    tool: "gabriel (rules)",
    model: { en: "no model", ar: "بلا نموذج" },
    note: { en: "The department and formula exist, there are no cycles, and ask-patterns are labelled needs-owner.", ar: "القسم والصيغة موجودان، ولا حلقات، وأنماط الطلب مُعلَّمة «تحتاج المالك»." },
  },
  {
    n: 3,
    who: { en: "You press “Open as issues”", ar: "تضغط «افتح كقضايا»" },
    tool: "gabriel plan --steps-file · ensure.mjs --parent",
    model: { en: "no model", ar: "بلا نموذج" },
    note: { en: "One parent issue, one sub-issue per step, each born with its labels.", ar: "قضية أم واحدة، وقضية فرعية لكل خطوة، تولد كل منها بوسومها." },
  },
  {
    n: 4,
    who: { en: "plan next runs a step", ar: "plan next ينفّذ خطوة" },
    tool: "department lead agent",
    model: { en: "the step's lane (table below)", ar: "مسار الخطوة (الجدول أدناه)" },
    note: { en: "A step starts only when the steps it depends on are closed.", ar: "لا تبدأ الخطوة إلا حين تُغلق الخطوات التي تعتمد عليها." },
  },
  {
    n: 5,
    who: { en: "A needs-owner step waits", ar: "خطوة «تحتاج المالك» تنتظر" },
    tool: "label needs-owner",
    model: { en: "nobody runs it", ar: "لا أحد ينفّذها" },
    note: { en: "Publishing, deploying, spending or messaging outside waits for your yes.", ar: "النشر والإطلاق والإنفاق والمراسلة الخارجية تنتظر موافقتك." },
  },
  {
    n: 6,
    who: { en: "Evidence closes the step", ar: "الدليل يغلق الخطوة" },
    tool: "status:review · accept loop",
    model: { en: "no model", ar: "بلا نموذج" },
    note: { en: "The agent posts proof on the issue and moves it to review. The accept loop closes it.", ar: "يضع الوكيل الدليل على القضية وينقلها إلى المراجعة. وتغلقها حلقة القبول." },
  },
  {
    n: 7,
    who: { en: "The ledger teaches the gate", ar: "السجل يعلّم البوابة" },
    tool: "learn-prompts.mjs",
    model: { en: "no model", ar: "بلا نموذج" },
    note: { en: "Every maintenance tick, repeated phrases and typo fixes become vocabulary for the next first message. A new misroute rule waits for a person's yes.", ar: "في كل دورة صيانة تصبح العبارات المتكررة وتصحيحات الأخطاء مفردات للرسالة الأولى التالية. وقاعدة التوجيه الجديدة تنتظر موافقة شخص." },
  },
]

/** Which model each lane runs on (kun/.claude/engine.json lanes). */
export const LANE_MODELS: { lanes: string; model: string }[] = [
  { lanes: "mechanical · lookup", model: "Haiku · low" },
  { lanes: "research", model: "Sonnet · low" },
  { lanes: "build", model: "Sonnet · medium" },
  { lanes: "judge", model: "Opus · high" },
  { lanes: "free", model: "OmniRoute · $0" },
]

// ---- one box, every channel ----

export interface HubGroup {
  id: "kun" | "agents" | "seats"
  title: T
  /** The target string family the chat stores (chat/target-pure.ts). */
  form: string
  items: string[]
}

export const CHANNELS: HubGroup[] = [
  { id: "kun", title: { en: "Kun", ar: "كُن" }, form: "kun", items: ["Claude"] },
  { id: "agents", title: { en: "Coding agents", ar: "وكلاء البرمجة" }, form: "agent:<driver>", items: ["Claude Code", "Codex", "Antigravity", "opencode", "Hermes", "free"] },
  { id: "seats", title: { en: "Web seats", ar: "مقاعد الويب" }, form: "seat:<id>", items: ["ChatGPT", "DeepSeek", "Gemini", "GLM"] },
]

export type SendKind = "seat" | "agent" | "kun" | "fallback" | "any"
export type SendHow = "picker" | "words" | "fallback" | "any"

export interface Send {
  n: number
  kind: SendKind
  how: SendHow
  /** The target as the chat stores it (null: the target is whatever the ladder finds). */
  target: string | null
  name: T
  note: T
}

export const SENDS: Send[] = [
  { n: 1, kind: "seat", how: "picker", target: "seat:chatgpt", name: { en: "ChatGPT seat", ar: "مقعد ChatGPT" }, note: { en: "You pick the seat in the box.", ar: "تختار المقعد في الصندوق." } },
  { n: 2, kind: "seat", how: "picker", target: "seat:deepseek", name: { en: "DeepSeek seat", ar: "مقعد DeepSeek" }, note: { en: "You pick another seat. Same gate, same ledger.", ar: "تختار مقعداً آخر. البوابة نفسها والسجل نفسه." } },
  { n: 3, kind: "agent", how: "picker", target: "agent:opencode", name: { en: "opencode", ar: "opencode" }, note: { en: "A coding agent, run inside the repo.", ar: "وكيل برمجة، يعمل داخل المستودع." } },
  { n: 4, kind: "agent", how: "words", target: "agent:codex", name: { en: "Codex", ar: "Codex" }, note: { en: "“Ask Codex to…” or «اطلب من codex…» switches the target for this chat.", ar: "«اطلب من codex…» أو “Ask Codex to…” تغيّر الهدف لهذه المحادثة." } },
  { n: 5, kind: "kun", how: "picker", target: "kun", name: { en: "Kun", ar: "كُن" }, note: { en: "The default target. Nothing to pick.", ar: "الهدف الافتراضي. لا شيء تختاره." } },
  { n: 6, kind: "fallback", how: "fallback", target: null, name: { en: "Claude is down: the ladder", ar: "Claude متوقف: السلّم" }, note: { en: "Ready free routes come first, then installed agents, then seats.", ar: "المسارات المجانية الجاهزة أولاً، ثم الوكلاء المثبتون، ثم المقاعد." } },
  { n: 7, kind: "any", how: "any", target: null, name: { en: "Any of the above", ar: "أي مما سبق" }, note: { en: "The target changes per send. The gate and the ledger never do.", ar: "الهدف يتغير مع كل إرسال. أما البوابة والسجل فلا يتغيران." } },
]

/** The fallback ladder when the chosen driver is unavailable (chat/rust.rs `ladder_after`): private work never uses it. */
export const LADDER: { en: string; ar: string }[] = [
  { en: "free routes", ar: "المسارات المجانية" },
  { en: "installed agents", ar: "الوكلاء المثبتون" },
  { en: "gemini", ar: "gemini" },
  { en: "chatgpt", ar: "chatgpt" },
  { en: "deepseek", ar: "deepseek" },
  { en: "glm", ar: "glm" },
]
