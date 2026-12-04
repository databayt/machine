// docs/order — pure data and geometry for "The order chain" page (no React, no IPC): the seven stations, the gate's
// scoring examples, the departments, Gabriel's plan as a graph, the variant grid and the scorecard. Plain relative
// imports with extensions so `node --test` runs it. Every user-facing string is { en, ar }.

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
    note: { en: "Splits a big ask into ordered steps. Anything public, paid or outward waits for the owner's yes.", ar: "يقسّم الطلب الكبير إلى خطوات مرتبة. وكل ما هو علني أو مدفوع أو خارجي ينتظر موافقة المالك." },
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

export interface Example {
  text: string
  rtl?: boolean
  scores: Record<string, number>
  why: string[]
  out: string
  sub?: string
}

/** Real scores from the gate (packs only) for three messages. */
export const EXAMPLES: Example[] = [
  { text: "what changed upstream in claude code this week", scores: { rnd: 6, tech: 3 }, why: ["claude code", "upstream"], out: "rnd" },
  { text: "make a poster with the school logo", scores: { image: 6 }, why: ["poster", "logo"], out: "image", sub: "graphics" },
  { text: "المعلم لا يستطيع الدخول للمنصة", rtl: true, scores: { support: 6 }, why: ["الدخول", "لا يستطيع"], out: "support" },
]

export const SCORE_MAX = 6

/** The four best departments for an example, highest first (ties keep the pack order). */
export function topScores(e: Example, count = 4): [string, number][] {
  return DEPT_IDS.map((d, i) => [d, e.scores[d] ?? 0, i] as const)
    .sort((a, b) => b[1] - a[1] || a[2] - b[2])
    .slice(0, count)
    .map(([d, v]) => [d, v])
}

/** Bar width in percent for a score. */
export function barPct(v: number): number {
  return Math.max(0, Math.min(100, (v / SCORE_MAX) * 100))
}

export interface Dumbbell {
  label: T
  /** Before and after, in picks, out of `of`. */
  before: number
  after: number
  of: number
}

export const COVERAGE: Dumbbell[] = [
  { label: { en: "Labelled, 51 prompts", ar: "موسومة، 51 طلباً" }, before: 24, after: 47, of: 51 },
  { label: { en: "Hold-out, 24 prompts", ar: "محجوزة، 24 طلباً" }, before: 8, after: 20, of: 24 },
]

/** Where the two dots and the span sit on a track, in percent. */
export function dumbbellPos(d: Dumbbell): { a: number; b: number; span: number } {
  const a = (d.before / d.of) * 100
  const b = (d.after / d.of) * 100
  return { a, b, span: b - a }
}

// ---- departments ----

export const DEPTS: { id: (typeof DEPT_IDS)[number]; ar: string; formulas: number; subs: string[] }[] = [
  { id: "tech", ar: "التقنية", formulas: 3, subs: ["web", "mobile", "infra"] },
  { id: "sales", ar: "المبيعات", formulas: 13, subs: ["leads", "deals"] },
  { id: "marketing", ar: "التسويق", formulas: 12, subs: ["copywriting", "translation", "relations"] },
  { id: "video", ar: "الفيديو", formulas: 38, subs: ["voiceover", "edit", "capture"] },
  { id: "image", ar: "الصور", formulas: 3, subs: ["graphics", "screenshots"] },
  { id: "support", ar: "الدعم", formulas: 11, subs: ["desk", "incidents"] },
  { id: "business", ar: "الأعمال", formulas: 3, subs: ["vision", "coordination"] },
  { id: "rnd", ar: "البحث والتطوير", formulas: 3, subs: ["research", "benchmark"] },
]

export const FORMULA_MAX = 38

/** Width of a department's formula bar, in percent of the busiest department. */
export function formulaPct(n: number): number {
  return (n / FORMULA_MAX) * 100
}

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

// ---- the variant grid ----

export const FREE_COMBOS = 2000
export const REAL_VARIANTS = 430

export interface GridLayout {
  cols: number
  rows: number
  cell: number
  size: number
  ox: number
  oy: number
}

export function gridLayout(W: number, H: number, n = FREE_COMBOS): GridLayout {
  const cols = Math.max(1, Math.round(Math.sqrt(n * (W / H))))
  const rows = Math.ceil(n / cols)
  const cell = Math.min(W / cols, H / rows)
  return { cols, rows, cell, size: Math.max(1.5, cell * 0.78), ox: (W - cols * cell) / 2, oy: (H - rows * cell) / 2 }
}

/** Which squares are the real variants: a fixed pseudo-random pick, so the picture never shifts between draws. */
export function litSet(n = FREE_COMBOS, lit = REAL_VARIANTS, seed = 7): Set<number> {
  let s = seed
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const on = new Set<number>()
  while (on.size < lit) on.add(Math.floor(rnd() * n))
  return on
}

// ---- the scorecard ----

export const LANE_ROWS: { lane: string; runs: number; failPct: number; tokens: string; notional: string }[] = [
  { lane: "build", runs: 144, failPct: 90.3, tokens: "9,558,161", notional: "$23.36" },
  { lane: "free", runs: 86, failPct: 2.3, tokens: "71,284,548", notional: "$0" },
  { lane: "caller", runs: 2, failPct: 50, tokens: "1,035,425", notional: "$1.90" },
  { lane: "mechanical", runs: 2, failPct: 0, tokens: "507,811", notional: "$0.08" },
  { lane: "judge", runs: 1, failPct: 0, tokens: "50,367", notional: "$0.28" },
]

/** A lane's failure rate is an alarm above the 10% target. */
export const FAIL_TARGET = 10
export const isAlarm = (failPct: number): boolean => failPct > FAIL_TARGET

export const FIGURES: { n: string; text: T; alarm?: boolean }[] = [
  { n: "100%", text: { en: "gate picked (10 of 10 messages) · target ≥ 80%", ar: "اختارت البوابة (10 من 10 رسائل) · الهدف ≥ 80%" } },
  { n: "0%", text: { en: "formula and sub matched: no message has used the new app yet", ar: "تطابق الصيغة والقسم الفرعي: لم تستخدم أي رسالة التطبيق الجديد بعد" } },
  { n: "56.6%", alarm: true, text: { en: "of 235 runs failed · target ≤ 10%", ar: "من 235 تشغيلاً فشلت · الهدف ≤ 10%" } },
  { n: "9", alarm: true, text: { en: "runs answered by Fable · target 0", ar: "تشغيلات أجابها Fable · الهدف 0" } },
]

// ---- issues ----

export const REPO_URL = "https://github.com/databayt/kun/issues/"

export const ISSUES: { n: number; title: T; status: "open" | "built" | "owed" }[] = [
  { n: 249, title: { en: "Order epic: gate → prompt → Gabriel → department → steps", ar: "ملحمة الترتيب: البوابة ← الطلب ← جبريل ← القسم ← الخطوات" }, status: "open" },
  { n: 250, title: { en: "Gate routes to formulas, Arabic formulas, more keywords", ar: "البوابة توجّه إلى الصيغ، صيغ عربية، كلمات أكثر" }, status: "built" },
  { n: 251, title: { en: "Sub-departments in every pack", ar: "أقسام فرعية في كل حزمة" }, status: "built" },
  { n: 252, title: { en: "gabriel plan: an ask becomes a parent and sub-issues", ar: "gabriel plan: الطلب يصبح قضية أم وقضايا فرعية" }, status: "built" },
  { n: 253, title: { en: "gabriel score: one scorecard", ar: "gabriel score: بطاقة أداء واحدة" }, status: "built" },
  { n: 256, title: { en: "Design for gabriel plan", ar: "تصميم gabriel plan" }, status: "built" },
  { n: 260, title: { en: "Unattended runs answered by Fable", ar: "تشغيلات بلا إشراف أجابها Fable" }, status: "owed" },
]

export const issueUrl = (n: number): string => `${REPO_URL}${n}`
