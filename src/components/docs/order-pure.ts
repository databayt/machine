// docs/order — pure data and geometry for "The order chain" page (no React, no IPC): the seven stations, the shape of the
// company, how it becomes context, the first message worked through, delegation (Gabriel's plan as a graph) and the
// channels one box reaches. Plain relative imports with extensions so `node --test` runs it. Every user-facing string is { en, ar }.

export interface T {
  en: string
  ar: string
}

// ---- the chain ----

export const STATIONS: { id: string; name: T; note: T; hot?: boolean }[] = [
  {
    id: "doors",
    name: { en: "Doors", ar: "الأبواب" },
    note: { en: "Chat, terminal, voice, Slack or an issue. However it arrives, the request enters one chain.", ar: "محادثة أو طرفية أو صوت أو Slack أو قضية. أياً كان مدخله، يدخل الطلب سلسلة واحدة." },
  },
  {
    id: "gate",
    name: { en: "Gate", ar: "البوابة" },
    note: { en: "Fixes typos, scores the words against 8 department packs and picks the formula. It counts, it never guesses.", ar: "يصحح الأخطاء، ويحسب الكلمات أمام 8 حزم أقسام، ويختار الصيغة. يحسب ولا يخمّن." },
  },
  {
    id: "prompt",
    name: { en: "Prompt", ar: "الطلب" },
    note: { en: "Fills the formula in Arabic or English: the goal, the context, what is missing, and when it is done.", ar: "يملأ الصيغة بالعربية أو الإنجليزية: الهدف والسياق وما ينقص ومتى يكتمل العمل." },
  },
  {
    id: "jibril",
    name: { en: "Gabriel", ar: "جبريل" },
    note: { en: "A small model reads a first message the gate left open. Splits a big ask into ordered steps. Anything public, paid or outward waits for the owner's yes.", ar: "نموذج صغير يقرأ الرسالة الأولى التي تركتها البوابة مفتوحة. ويقسّم الطلب الكبير إلى خطوات مرتبة. وكل ما هو علني أو مدفوع أو خارجي ينتظر موافقة المالك." },
    hot: true,
  },
  {
    id: "department",
    name: { en: "Department", ar: "القسم" },
    note: { en: "The lead agent runs each step on its lane, inside the repos and rules of its pack.", ar: "الوكيل القائد ينفّذ كل خطوة على مساره، داخل مستودعات حزمته وقواعدها." },
  },
  {
    id: "steps",
    name: { en: "Steps", ar: "الخطوات" },
    note: { en: "Each step is a GitHub sub-issue. It closes only with evidence: a commit, a link, a screenshot.", ar: "كل خطوة قضية فرعية على GitHub. ولا تُغلق إلا بدليل: إيداع أو رابط أو لقطة شاشة." },
  },
  {
    id: "ledger",
    name: { en: "Ledger", ar: "السجل" },
    note: { en: "Accepts the work, scores it and learns. New words and misroutes flow back to sharpen the gate.", ar: "يقبل العمل ويقيّمه ويتعلّم. والكلمات الجديدة وأخطاء التوجيه تعود لتشحذ البوابة." },
  },
]

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export interface ChainLayout {
  vertical: boolean
  boxes: Box[]
  gap: number
  /** The dashed learning loop from the ledger back to the gate: straight segments, square corners. */
  loop: string
  /** Where the loop's caption sits. */
  loopLabel: { x: number; y: number }
}

/** Horizontal from 900px wide (room for the notes), vertical below. */
export const CHAIN_BREAK = 900

export function chainLayout(W: number, H: number): ChainLayout {
  const n = STATIONS.length
  const boxes: Box[] = []
  let gap: number
  let loop: string
  let loopLabel: { x: number; y: number }
  const vertical = W < CHAIN_BREAK
  if (!vertical) {
    const m = 16
    gap = Math.max(12, W * 0.018)
    const w = (W - 2 * m - gap * (n - 1)) / n
    for (let i = 0; i < n; i++) boxes.push({ x: m + i * (w + gap), y: 16, w, h: 210 })
    const a = boxes[6]
    const b = boxes[1]
    const yb = a.y + a.h
    const ly = yb + 48
    const ax = a.x + a.w / 2
    const bx = b.x + b.w / 2
    loop = `M${ax},${yb} V${ly} H${bx} V${yb + 6}`
    loopLabel = { x: (ax + bx) / 2, y: ly - 8 }
  } else {
    const m = 14
    gap = 16
    const w = W - 2 * m - 40
    const h = (H - 30 - gap * (n - 1)) / n
    for (let i = 0; i < n; i++) boxes.push({ x: m, y: 10 + i * (h + gap), w, h })
    const a = boxes[6]
    const b = boxes[1]
    const rx = W - m - 6
    loop = `M${a.x + a.w},${a.y + a.h / 2} H${rx} V${b.y + b.h / 2} H${b.x + b.w + 6}`
    loopLabel = { x: rx - 6, y: (a.y + b.y) / 2 }
  }
  return { vertical, boxes, gap, loop, loopLabel }
}

/** Greedy word wrap on a character budget; never returns an empty list for non-empty text. */
export function wrapText(text: string, max: number): string[] {
  const lines: string[] = []
  let cur = ""
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = cur ? `${cur} ${word}` : word
    if (next.length > max && cur) {
      lines.push(cur)
      cur = word
    } else cur = next
  }
  if (cur) lines.push(cur)
  return lines
}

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

export interface DagLayout {
  vertical: boolean
  pos: Map<number, Box>
  edges: { from: number; to: number; d: string }[]
}

/** Left to right from 600px wide; top to bottom (one row per column) below. */
export function dagLayout(steps: Step[], W: number, H: number): DagLayout {
  const cols = columnsOf(steps)
  const C = cols.length
  const vertical = W < 600
  const pos = new Map<number, Box>()
  if (!vertical) {
    const m = 8
    const g = W * 0.035
    const cw = (W - 2 * m - g * (C - 1)) / C
    const nh = 92
    cols.forEach((c, i) => {
      const total = c.length * nh + (c.length - 1) * 22
      const y0 = (H - total) / 2
      c.forEach((s, j) => pos.set(s.id, { x: m + i * (cw + g), y: y0 + j * (nh + 22), w: cw, h: nh }))
    })
  } else {
    const m = 6
    const g = 40
    const rh = (H - g * (C - 1) - 12) / C
    cols.forEach((c, i) => {
      const gw = 10
      const cw = (W - 2 * m - gw * (c.length - 1)) / c.length
      c.forEach((s, j) => pos.set(s.id, { x: m + j * (cw + gw), y: 6 + i * (rh + g), w: cw, h: rh }))
    })
  }
  const edges: DagLayout["edges"] = []
  for (const s of steps)
    for (const d of s.dep) {
      const a = pos.get(d)
      const b = pos.get(s.id)
      if (!a || !b) continue
      if (!vertical) {
        const x1 = a.x + a.w
        const y1 = a.y + a.h / 2
        const x2 = b.x - 2
        const y2 = b.y + b.h / 2
        const mx = (x1 + x2) / 2
        edges.push({ from: d, to: s.id, d: `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}` })
      } else {
        const x1 = a.x + a.w / 2
        const y1 = a.y + a.h
        const x2 = b.x + b.w / 2
        const y2 = b.y - 2
        const my = (y1 + y2) / 2
        edges.push({ from: d, to: s.id, d: `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}` })
      }
    }
  return { vertical, pos, edges }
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
  { id: "video", ar: "الفيديو", formulas: 38, subs: ["voiceover", "edit", "capture"], repos: DEPT_REPOS.video },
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
export const SHAPE_BREAK = 720

export interface ShapeLayout {
  vertical: boolean
  depts: Box[]
  repos: Box[]
  /** Square-cornered edges from a department to each repo it may touch (empty when stacked). */
  edges: { dept: number; repo: number; d: string }[]
  /** Column captions: where they are drawn. */
  heads: { depts: { x: number; y: number }; repos: { x: number; y: number } }
}

export function shapeLayout(W: number, H: number): ShapeLayout {
  const m = 12
  const top = 30
  const gap = 8
  const nd = DEPTS.length
  const nr = REPO_BLOCKS.length
  if (W < SHAPE_BREAK) {
    const dh = 72
    const rh = 70
    const w = W - 2 * m
    const depts: Box[] = DEPTS.map((_, i) => ({ x: m, y: top + i * (dh + gap), w, h: dh }))
    const y2 = top + nd * dh + (nd - 1) * gap + 34
    const repos: Box[] = REPO_BLOCKS.map((_, i) => ({ x: m, y: y2 + i * (rh + gap), w, h: rh }))
    return { vertical: true, depts, repos, edges: [], heads: { depts: { x: m, y: 16 }, repos: { x: m, y: y2 - 12 } } }
  }
  const dw = Math.round(W * 0.34)
  const rw = Math.round(W * 0.3)
  const dh = (H - top - m - gap * (nd - 1)) / nd
  const rh = (H - top - m - gap * (nr - 1)) / nr
  const depts: Box[] = DEPTS.map((_, i) => ({ x: m, y: top + i * (dh + gap), w: dw, h: dh }))
  const repos: Box[] = REPO_BLOCKS.map((_, i) => ({ x: W - m - rw, y: top + i * (rh + gap), w: rw, h: rh }))
  const x1 = m + dw
  const x2 = W - m - rw
  const step = (x2 - x1 - 28) / (nd - 1)
  const edges: ShapeLayout["edges"] = []
  DEPTS.forEach((d, i) => {
    const tx = x1 + 14 + i * step
    const ya = depts[i].y + depts[i].h / 2
    for (const r of d.repos) {
      const j = REPO_BLOCKS.findIndex((x) => x.repo === r)
      if (j < 0) continue
      const yb = repos[j].y + repos[j].h / 2
      edges.push({ dept: i, repo: j, d: `M${x1},${ya} H${tx} V${yb} H${x2}` })
    }
  })
  return { vertical: false, depts, repos, edges, heads: { depts: { x: m, y: 16 }, repos: { x: x2, y: 16 } } }
}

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

export const HUB_BREAK = 720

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

export interface HubLayout {
  vertical: boolean
  ring: Box
  composer: Box
  ringTop: { x: number; y: number }
  ringBottom: { x: number; y: number }
  groups: { id: HubGroup["id"]; box: Box; d: string }[]
}

export function hubLayout(W: number, H: number): HubLayout {
  const m = 12
  if (W < HUB_BREAK) {
    const ring: Box = { x: m, y: m, w: W - 2 * m, h: 130 }
    const composer: Box = { x: ring.x + 16, y: ring.y + 38, w: ring.w - 32, h: 54 }
    const bx = m + 14
    const gx = m + 30
    const gw = W - gx - m
    const hs = [66, 124, 88]
    let y = ring.y + ring.h + 34
    const groups = CHANNELS.map((g, i) => {
      const box: Box = { x: gx, y, w: gw, h: hs[i] }
      y += hs[i] + 12
      return { id: g.id, box, d: `M${bx},${ring.y + ring.h} V${box.y + box.h / 2} H${gx}` }
    })
    return { vertical: true, ring, composer, ringTop: { x: ring.x + ring.w / 2, y: ring.y + 22 }, ringBottom: { x: ring.x + ring.w / 2, y: ring.y + ring.h - 14 }, groups }
  }
  const ring: Box = { x: m, y: m, w: Math.round(W * 0.34), h: H - 2 * m }
  const composer: Box = { x: ring.x + 16, y: ring.y + ring.h / 2 - 40, w: ring.w - 32, h: 80 }
  const gw = Math.round(W * 0.4)
  const gx = W - m - gw
  const avail = H - 2 * m - 2 * 12
  const hs = [0.2, 0.45, 0.35].map((f) => avail * f)
  const rx = ring.x + ring.w
  const bx = (rx + gx) / 2
  const cy = ring.y + ring.h / 2
  let y = m
  const groups = CHANNELS.map((g, i) => {
    const box: Box = { x: gx, y, w: gw, h: hs[i] }
    y += hs[i] + 12
    return { id: g.id, box, d: `M${rx},${cy} H${bx} V${box.y + box.h / 2} H${gx}` }
  })
  return { vertical: false, ring, composer, ringTop: { x: ring.x + ring.w / 2, y: ring.y + 26 }, ringBottom: { x: ring.x + ring.w / 2, y: ring.y + ring.h - 18 }, groups }
}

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
