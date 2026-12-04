"use client"

// docs/order — "The order chain": the explainer drawn inside the guide. Seven drawings, all inline SVG sized from the
// measured box (ResizeObserver), coloured with the app's tokens; the lane colours are a small fixed set that reads in
// light and dark. Figures stay LTR (dir="ltr"); the words in them are translated. Geometry lives in order-pure.ts.
import { useEffect, useRef, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { cn } from "@/lib/utils"

import { openExternal } from "../web/actions"
import {
  ASK, barPct, chainLayout, COVERAGE, dagLayout, DEPTS, dumbbellPos, EXAMPLES, FIGURES, formulaPct, gridLayout, isAlarm, ISSUES, issueUrl, LANE_ROWS, LANES, litSet, RULES, STATIONS, STEPS, topScores, wrapText,
  type Lane,
} from "./order-pure"

const LANE_CLASS: Record<Lane | "owner", string> = {
  research: "text-teal-600 dark:text-teal-400",
  free: "text-green-600 dark:text-green-400",
  build: "text-blue-600 dark:text-blue-400",
  mechanical: "text-zinc-500 dark:text-zinc-400",
  owner: "text-red-600 dark:text-red-400",
}
const LANE_BG: Record<Lane | "owner", string> = {
  research: "bg-teal-600 dark:bg-teal-400",
  free: "bg-green-600 dark:bg-green-400",
  build: "bg-blue-600 dark:bg-blue-400",
  mechanical: "bg-zinc-500 dark:bg-zinc-400",
  owner: "bg-red-600 dark:bg-red-400",
}
const RED = "text-red-600 dark:text-red-400"

const copy = {
  chainHead: { en: "Seven stations, one loop", ar: "سبع محطات، حلقة واحدة" },
  chainLead: {
    en: "Every door uses the same gate. The ledger at the end teaches the gate new words, so the chain gets better the more it is used.",
    ar: "كل باب يستخدم البوابة نفسها. والسجل في النهاية يعلّم البوابة كلمات جديدة، فتتحسن السلسلة كلما استُخدمت.",
  },
  chainAlt: { en: "The chain: doors, gate, prompt, Gabriel, department, steps, ledger, with the ledger feeding back into the gate", ar: "السلسلة: الأبواب، البوابة، الطلب، جبريل، القسم، الخطوات، السجل، والسجل يعود إلى البوابة" },
  chainCap: {
    en: "A message (the moving dot) passes each station once. The dashed return line is the learning loop: misroutes and new phrases go back into the gate's vocabulary.",
    ar: "تمر الرسالة (النقطة المتحركة) بكل محطة مرة واحدة. الخط المتقطع هو حلقة التعلم: الأخطاء في التوجيه والعبارات الجديدة تعود إلى مفردات البوابة.",
  },
  loop: { en: "learns new words and misroutes", ar: "يتعلم كلمات جديدة وأخطاء التوجيه" },
  gateHead: { en: "The gate scores words, it does not guess", ar: "البوابة تحسب الكلمات ولا تخمّن" },
  gateLead: {
    en: "Each department pack holds keywords, skills, repos and formula trigger phrases. The gate adds up the points each department earns from the message. It picks a department only when the winner is clear. Otherwise your own choice stands, and a cheap model rewrites the message.",
    ar: "كل حزمة قسم فيها كلمات مفتاحية ومهارات ومستودعات وعبارات تشغيل الصيغ. تجمع البوابة النقاط التي يكسبها كل قسم من الرسالة. ولا تختار قسماً إلا حين يكون الفائز واضحاً. وإلا بقي اختيارك، وأعاد نموذج رخيص كتابة الرسالة.",
  },
  coverage: { en: "Coverage today", ar: "التغطية اليوم" },
  coverageCap: {
    en: "Hollow dot: before. Solid dot: after. Every pick was right on the labelled set. On the hold-out set, written before any tuning, 19 of the 20 picks were right.",
    ar: "النقطة المفرغة: قبل. النقطة الممتلئة: بعد. كل اختيار كان صحيحاً في المجموعة الموسومة. وفي المجموعة المحجوزة، المكتوبة قبل أي ضبط، صح 19 اختياراً من 20.",
  },
  examplesCap: {
    en: "Real scores from the current gate, packs only, for three messages. The winning department is highlighted; the tags show which words earned the points and which sub-department was picked.",
    ar: "نتائج حقيقية من البوابة الحالية، الحزم فقط، لثلاث رسائل. القسم الفائز مظلّل؛ والوسوم تبيّن الكلمات التي كسبت النقاط والقسم الفرعي المختار.",
  },
  deptHead: { en: "Eight departments, nineteen sub-departments", ar: "ثمانية أقسام، تسعة عشر قسماً فرعياً" },
  deptLead: {
    en: "A sub-department is data inside its parent's pack: its own keywords, formulas, skills and repos. It is never a new agent. Saying a sub's name routes to its parent. The bar under each name shows how many formulas (task templates) the department has, out of 86.",
    ar: "القسم الفرعي بيانات داخل حزمة أمّه: كلماته وصيغه ومهاراته ومستودعاته. وليس وكيلاً جديداً أبداً. ذكر اسمه يوجّه إلى أمّه. والشريط تحت كل اسم يبيّن عدد صيغ القسم (قوالب المهام) من أصل 86.",
  },
  formulas: { en: "formulas", ar: "صيغة" },
  gabrielHead: { en: "Gabriel splits an ask into ordered sub-issues", ar: "جبريل يقسّم الطلب إلى قضايا فرعية مرتبة" },
  gabrielLead: {
    en: "One Opus call splits the ask. Then rules check every step: the department and formula must exist, the graph must have no loops, and any publish, deploy, spending or outside message waits for your yes. Each step becomes a GitHub sub-issue under one parent. Below is the real plan it made for one test ask (a dry run, nothing opened).",
    ar: "نداء واحد إلى Opus يقسّم الطلب. ثم تفحص القواعد كل خطوة: يجب أن يوجد القسم والصيغة، وألا يكون في الرسم حلقات، وأن ينتظر أي نشر أو إطلاق أو إنفاق أو رسالة خارجية موافقتك. وتصبح كل خطوة قضية فرعية على GitHub تحت قضية أم واحدة. وفيما يلي الخطة الحقيقية لطلب تجريبي (تشغيل تجريبي، لم يُفتح شيء).",
  },
  dagAlt: { en: "Eight steps in five columns from discount terms to publishing; the publish step waits for the owner", ar: "ثماني خطوات في خمسة أعمدة من شروط الخصم إلى النشر؛ وخطوة النشر تنتظر المالك" },
  dagCap: {
    en: "Read left to right: a step starts only when the steps pointing at it are closed. Colour is the model lane the step runs on. The red step carries the needs-owner label and waits for you. At most two steps run at once on this Mac.",
    ar: "اقرأ من اليسار إلى اليمين: لا تبدأ الخطوة إلا حين تُغلق الخطوات التي تشير إليها. اللون هو مسار النموذج الذي تعمل عليه الخطوة. الخطوة الحمراء تحمل وسم «تحتاج المالك» وتنتظرك. وتعمل خطوتان على الأكثر معاً على هذا الجهاز.",
  },
  varHead: { en: "Route to the formula, not to the combination", ar: "وجّه إلى الصيغة لا إلى التركيبة" },
  varA: {
    en: "If every axis were free, a message could land in about 2,000 places: 5 doors × about 20 departments and subs × 4 routes × 5 lanes. Most of those places mean nothing.",
    ar: "لو كان كل محور حراً لأمكن أن تهبط الرسالة في نحو 2000 مكان: 5 أبواب × نحو 20 قسماً وقسماً فرعياً × 4 مسارات × 5 ممرات. ومعظم هذه الأماكن بلا معنى.",
  },
  varB: {
    en: "A formula already fixes the route, the gate, the slots and the lane. So the gate only has to answer one question: which formula? That leaves 86 formulas × 5 doors, about 430 real variants. A new formula is added only when the ledger shows the same ask repeating.",
    ar: "الصيغة تثبّت المسار والبوابة والخانات والممر. فلا يبقى على البوابة إلا سؤال واحد: أي صيغة؟ فيبقى 86 صيغة × 5 أبواب، أي نحو 430 تنويعة حقيقية. ولا تُضاف صيغة جديدة إلا حين يُظهر السجل تكرار الطلب نفسه.",
  },
  free: { en: "free combinations", ar: "تركيبة حرة" },
  real: { en: "formula × door", ar: "صيغة × باب" },
  gridAlt: { en: "2,000 squares, 430 of them highlighted", ar: "2000 مربع، 430 منها مظلّلة" },
  gridCap: { en: "Each square is one combination. The highlighted ones exist as a formula reached from a door.", ar: "كل مربع تركيبة واحدة. المظلّلة منها موجودة كصيغة يُصل إليها من باب." },
  scoreHead: { en: "The scorecard found a leak on its first run", ar: "وجدت بطاقة الأداء تسرباً من أول تشغيل" },
  scoreLead: {
    en: "gabriel score reads the gate ledger, the run ledger and the step issues for the last 7 days and checks each against its target.",
    ar: "يقرأ gabriel score سجل البوابة وسجل التشغيلات وقضايا الخطوات لآخر 7 أيام ويقارن كلاً منها بهدفه.",
  },
  lane: { en: "Lane", ar: "الممر" },
  runs: { en: "Runs", ar: "التشغيلات" },
  failed: { en: "Failed", ar: "الفاشلة" },
  fail: { en: "Fail", ar: "الفشل" },
  tokens: { en: "Tokens", ar: "الرموز" },
  notional: { en: "Notional", ar: "التقديري" },
  fableHead: { en: "Fable ran unattended.", ar: "عمل Fable بلا إشراف." },
  fableBody: {
    en: "On 1 and 3 December, seek:tailor (8 runs) and jobs:facts (1 run) asked for Sonnet, but Fable answered part of each run, about $22 notional. The guard checks only the model a run asks for. Check claude.ai → Settings → Usage for credit charges on those dates. Filed as",
    ar: "في 1 و3 ديسمبر طلب seek:tailor (8 تشغيلات) وjobs:facts (تشغيل واحد) نموذج Sonnet، لكن Fable أجاب جزءاً من كل تشغيل، بنحو 22$ تقديرياً. الحارس يفحص النموذج الذي يطلبه التشغيل فقط. راجع claude.ai ← الإعدادات ← الاستخدام لأي رسوم على هذين اليومين. سُجّلت في",
  },
  nextHead: { en: "Built, and what is still owed", ar: "ما بُني وما بقي" },
  nextLead: {
    en: "All four slices are on main in both repos. Nothing has been sent through the running app yet, so the new formula and sub fields are proven by tests, not by a live message.",
    ar: "الشرائح الأربع كلها على main في المستودعين. ولم تُرسل أي رسالة عبر التطبيق العامل بعد، فحقول الصيغة والقسم الفرعي الجديدة مثبتة بالاختبارات لا برسالة حية.",
  },
  owed: {
    en: "Owed: a live Arabic and English send in pnpm tauri dev; a phrase like “claude code” should stop code also counting for tech; gabriel plan --parent for an existing issue; the build lane's 90% failures.",
    ar: "المتبقي: إرسال حي بالعربية والإنجليزية في pnpm tauri dev؛ وعبارة مثل «claude code» يجب ألا تحتسب كلمة code لقسم tech أيضاً؛ وgabriel plan --parent لقضية موجودة؛ وفشل ممر البناء بنسبة 90%.",
  },
  status: {
    open: { en: "open", ar: "مفتوحة" },
    built: { en: "built", ar: "مبنية" },
    owed: { en: "owed", ar: "متبقية" },
  },
  nav: {
    chain: { en: "The chain", ar: "السلسلة" },
    gate: { en: "Gate", ar: "البوابة" },
    depts: { en: "Departments", ar: "الأقسام" },
    gabriel: { en: "Gabriel", ar: "جبريل" },
    variants: { en: "Variants", ar: "التنويعات" },
    score: { en: "Scorecard", ar: "بطاقة الأداء" },
    next: { en: "What's left", ar: "ما بقي" },
  },
  epic: { en: "epic", ar: "الملحمة" },
} as const

const link = "text-blue-600 underline-offset-4 hover:underline dark:text-blue-400"

/** An external address opens in the system browser, the way the rest of the app does it. */
function Ext({ url, children }: { url: string; children: React.ReactNode }) {
  return (
    <a
      href={url}
      className={link}
      onClick={(e) => {
        e.preventDefault()
        void openExternal(url)
      }}
    >
      {children}
    </a>
  )
}

/** The measured width and height of an element, kept current by a ResizeObserver. */
function useSize<T extends HTMLElement>(): [React.RefObject<T | null>, { w: number; h: number }] {
  const ref = useRef<T | null>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const read = () => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }))
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, size]
}

function useReducedMotion(): boolean {
  const [reduce, setReduce] = useState(false)
  useEffect(() => {
    const q = window.matchMedia("(prefers-reduced-motion: reduce)")
    const on = () => setReduce(q.matches)
    on()
    q.addEventListener("change", on)
    return () => q.removeEventListener("change", on)
  }, [])
  return reduce
}

/** A drawing: a box of the given height whose SVG is drawn from the measured size. Always LTR. */
function Figure({ label, heights, caption, children }: { label: string; heights: [number, number]; caption: string; children: (w: number, h: number) => React.ReactNode }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  return (
    <figure className="m-0 flex flex-col gap-2" dir="ltr">
      <div ref={ref} className="relative w-full" style={{ height: w > 0 && w < 600 ? heights[1] : heights[0] }}>
        {w > 0 && h > 0 && (
          <svg role="img" aria-label={label} width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="absolute inset-0 fill-foreground text-foreground">
            {children(w, h)}
          </svg>
        )}
      </div>
      <figcaption className="text-sm text-muted-foreground" dir="auto">
        {caption}
      </figcaption>
    </figure>
  )
}

const halo = { paintOrder: "stroke", strokeLinejoin: "round" } as const

function Chain({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const reduce = useReducedMotion()
  return (
    <Figure label={t(copy.chainAlt)} heights={[330, 640]} caption={t(copy.chainCap)}>
      {(w, h) => {
        const L = chainLayout(w, h)
        return (
          <>
            <defs>
              <marker id="order-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                <path d="M0,0L10,5L0,10z" fill="currentColor" />
              </marker>
            </defs>
            {L.boxes.map((b, i) => {
              const s = STATIONS[i]
              const next = L.boxes[i + 1]
              const note = wrapText(t(s.note), L.vertical ? 200 : Math.max(10, Math.floor(b.w / 7.4)))
              return (
                <g key={s.id}>
                  <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={10} className={s.hot ? "fill-primary stroke-none" : "fill-muted stroke-border"} />
                  {L.vertical ? (
                    <>
                      <text x={b.x + 14} y={b.y + b.h / 2 - 4} fontSize={15} fontWeight={600} className={s.hot ? "fill-primary-foreground" : "fill-foreground"}>
                        {t(s.name)}
                      </text>
                      <text x={b.x + 14} y={b.y + b.h / 2 + 15} fontSize={12} className={s.hot ? "fill-primary-foreground" : "fill-muted-foreground"}>
                        {note.join(" ")}
                      </text>
                    </>
                  ) : (
                    <>
                      <text x={b.x + b.w / 2} y={b.y + 30} textAnchor="middle" fontSize={15} fontWeight={600} className={s.hot ? "fill-primary-foreground" : "fill-foreground"}>
                        {t(s.name)}
                      </text>
                      <text textAnchor="middle" fontSize={12} className={s.hot ? "fill-primary-foreground" : "fill-muted-foreground"}>
                        {note.map((l, k) => (
                          <tspan key={k} x={b.x + b.w / 2} y={b.y + 56 + k * 16}>
                            {l}
                          </tspan>
                        ))}
                      </text>
                    </>
                  )}
                  {next &&
                    (L.vertical ? (
                      <line x1={b.x + b.w / 2} y1={b.y + b.h} x2={b.x + b.w / 2} y2={b.y + b.h + L.gap - 2} stroke="currentColor" strokeWidth={1.6} markerEnd="url(#order-arrow)" />
                    ) : (
                      <line x1={b.x + b.w + 1} y1={b.y + b.h / 2} x2={b.x + b.w + L.gap - 2} y2={b.y + b.h / 2} stroke="currentColor" strokeWidth={1.6} markerEnd="url(#order-arrow)" />
                    ))}
                </g>
              )
            })}
            <g className="text-primary">
              <path d={L.loop} fill="none" stroke="currentColor" strokeWidth={1.6} strokeDasharray="5 5" markerEnd="url(#order-arrow)" />
              <text x={L.loopLabel.x} y={L.loopLabel.y} textAnchor={L.vertical ? "end" : "middle"} fontSize={13} className="fill-primary" style={halo}>
                {t(copy.loop)}
              </text>
            </g>
            {!reduce && (
              <circle r={7} className={cn("fill-red-600 dark:fill-red-400")}>
                <animateMotion dur="7s" repeatCount="indefinite" path={L.tokenPath} />
              </circle>
            )}
          </>
        )
      }}
    </Figure>
  )
}

function Gate({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const ar = lang === "ar"
  return (
    <section id="order-gate" className="flex scroll-mt-16 flex-col gap-4">
      <h2 className="text-balance text-2xl font-semibold leading-tight tracking-[-0.02em] sm:text-3xl">{t(copy.gateHead)}</h2>
      <p className="leading-relaxed">{t(copy.gateLead)}</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {RULES.map((r) => (
          <div key={r.n} className="flex flex-col gap-1 border-t-2 border-primary pt-2">
            <span className="text-2xl font-bold leading-none" dir="ltr">
              {r.n}
            </span>
            <span className="text-sm text-muted-foreground">{t(r.text)}</span>
          </div>
        ))}
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {EXAMPLES.map((e) => (
          <div key={e.text} className="flex flex-col gap-2 rounded-lg border p-4">
            <p dir={e.rtl ? "rtl" : "ltr"} className="font-medium">
              “{e.text}”
            </p>
            <div dir="ltr" className="flex flex-col gap-1">
              {topScores(e).map(([d, v]) => (
                <div key={d} className={cn("grid grid-cols-[5.5rem_minmax(0,1fr)_1.5rem] items-center gap-2 text-sm", d === e.out && "font-semibold")}>
                  <span>{d}</span>
                  <div className="h-2.5 rounded-sm bg-muted">
                    <div className={cn("h-full rounded-sm", d === e.out ? "bg-primary" : "bg-muted-foreground/60")} style={{ width: `${barPct(v)}%` }} />
                  </div>
                  <span className="text-end tabular-nums">{v}</span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5 text-sm" dir={e.rtl ? "rtl" : "ltr"}>
              {e.why.map((w) => (
                <span key={w} className="rounded-full border bg-muted px-2.5 py-0.5">
                  {w}
                </span>
              ))}
              <span className="rounded-full border px-2.5 py-0.5" dir="ltr">
                → {e.out}
                {e.sub ? ` / ${e.sub}` : ""}
              </span>
            </div>
          </div>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">{t(copy.examplesCap)}</p>
      <h3 className="text-sm text-muted-foreground">{t(copy.coverage)}</h3>
      <div dir="ltr" className="flex flex-col gap-5 pt-3">
        {COVERAGE.map((d) => {
          const p = dumbbellPos(d)
          return (
            <div key={d.label.en} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] items-center gap-3 text-sm">
              <span dir={ar ? "rtl" : "ltr"} className={ar ? "text-end" : ""}>
                {t(d.label)}
              </span>
              <div className="relative mx-3 h-6">
                <div className="absolute inset-x-0 top-[11px] h-0.5 bg-border" />
                <div className="absolute top-[9px] h-1.5 rounded-sm bg-primary" style={{ left: `${p.a}%`, width: `${p.span}%` }} />
                <span className="absolute top-1 size-4 -translate-x-1/2 rounded-full border-[3px] border-primary bg-background" style={{ left: `${p.a}%` }} />
                <span className="absolute top-1 size-4 -translate-x-1/2 rounded-full border-[3px] border-primary bg-primary" style={{ left: `${p.b}%` }} />
                <span className="absolute -top-4 -translate-x-1/2 text-xs text-muted-foreground" style={{ left: `${p.a}%` }}>
                  {d.before}
                </span>
                <span className="absolute -top-4 -translate-x-1/2 text-xs font-semibold" style={{ left: `${p.b}%` }}>
                  {d.after}
                </span>
              </div>
            </div>
          )
        })}
      </div>
      <p className="text-sm text-muted-foreground">{t(copy.coverageCap)}</p>
    </section>
  )
}

function Departments({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const ar = lang === "ar"
  return (
    <section id="order-depts" className="flex scroll-mt-16 flex-col gap-4">
      <h2 className="text-balance text-2xl font-semibold leading-tight tracking-[-0.02em] sm:text-3xl">{t(copy.deptHead)}</h2>
      <p className="leading-relaxed">{t(copy.deptLead)}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {DEPTS.map((d) => (
          <div key={d.id} className="flex flex-col gap-2 rounded-lg border p-3.5">
            <h3 className="flex items-baseline justify-between gap-2 font-semibold">
              <span dir="ltr">{d.id}</span>
              {ar && <span className="text-sm font-normal text-muted-foreground">{d.ar}</span>}
            </h3>
            <span className="text-sm text-muted-foreground">
              {d.formulas} {t(copy.formulas)}
            </span>
            <div className="h-1.5 rounded-sm bg-muted" dir="ltr">
              <div className="h-full rounded-sm bg-primary" style={{ width: `${formulaPct(d.formulas)}%` }} />
            </div>
            <div className="flex flex-wrap gap-1.5" dir="ltr">
              {d.subs.map((s) => (
                <span key={s} className="rounded-md bg-muted px-2 py-0.5 text-sm">
                  {s}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

function Gabriel({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  return (
    <section id="order-gabriel" className="flex scroll-mt-16 flex-col gap-4">
      <h2 className="text-balance text-2xl font-semibold leading-tight tracking-[-0.02em] sm:text-3xl">{t(copy.gabrielHead)}</h2>
      <p className="leading-relaxed">{t(copy.gabrielLead)}</p>
      <p className="font-semibold">“{t(ASK)}”</p>
      <Figure label={t(copy.dagAlt)} heights={[430, 760]} caption={t(copy.dagCap)}>
        {(w, h) => {
          const L = dagLayout(STEPS, w, h)
          return (
            <>
              <defs>
                <marker id="order-dag-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M0,0L10,5L0,10z" className="fill-muted-foreground" />
                </marker>
              </defs>
              {L.edges.map((e) => (
                <path key={`${e.from}-${e.to}`} d={e.d} fill="none" strokeWidth={1.4} className="stroke-muted-foreground" markerEnd="url(#order-dag-arrow)" />
              ))}
              {STEPS.map((s) => {
                const b = L.pos.get(s.id)
                if (!b) return null
                const kind = s.owner ? "owner" : s.lane
                const max = Math.max(10, Math.floor((b.w - 20) / 6.6))
                const lines = wrapText(t(s.title), max).slice(0, 3)
                const dept = wrapText(s.dept, max)[0]
                return (
                  <g key={s.id} className={LANE_CLASS[kind]}>
                    <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={9} strokeWidth={s.owner ? 2.5 : 1.5} stroke="currentColor" className="fill-background" />
                    <rect x={b.x} y={b.y} width={6} height={b.h} rx={3} fill="currentColor" />
                    <text x={b.x + 14} y={b.y + 20} fontSize={12} className="fill-muted-foreground">
                      {s.id} · {s.lane}
                    </text>
                    {lines.map((l, i) => (
                      <text key={i} x={b.x + 14} y={b.y + 38 + i * 16} fontSize={13} fontWeight={600} fill="currentColor" className={s.owner ? undefined : "fill-foreground"}>
                        {l}
                      </text>
                    ))}
                    {b.h > 38 + lines.length * 16 + 8 && (
                      <text x={b.x + 14} y={b.y + 38 + lines.length * 16 + 4} fontSize={12} className="fill-muted-foreground">
                        {dept}
                      </text>
                    )}
                  </g>
                )
              })}
            </>
          )
        }}
      </Figure>
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
        {LANES.map((l) => (
          <span key={l.id} className="flex items-center gap-1.5">
            <b className={cn("inline-block size-3 rounded-[3px]", LANE_BG[l.id])} />
            {t(l.label)}
          </span>
        ))}
      </div>
    </section>
  )
}

function Variants({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const lit = litSet()
  return (
    <section id="order-variants" className="flex scroll-mt-16 flex-col gap-4">
      <h2 className="text-balance text-2xl font-semibold leading-tight tracking-[-0.02em] sm:text-3xl">{t(copy.varHead)}</h2>
      <p className="leading-relaxed">{t(copy.varA)}</p>
      <p className="leading-relaxed">{t(copy.varB)}</p>
      <div className="flex gap-8" dir="ltr">
        <div className="flex flex-col">
          <span className="text-3xl font-bold leading-tight">≈2,000</span>
          <span className="text-sm text-muted-foreground">{t(copy.free)}</span>
        </div>
        <div className="flex flex-col">
          <span className="text-3xl font-bold leading-tight text-primary">≈430</span>
          <span className="text-sm text-muted-foreground">{t(copy.real)}</span>
        </div>
      </div>
      <Figure label={t(copy.gridAlt)} heights={[300, 380]} caption={t(copy.gridCap)}>
        {(w, h) => {
          const g = gridLayout(w, h)
          const cells: React.ReactNode[] = []
          for (let i = 0; i < 2000; i++) {
            cells.push(
              <rect key={i} x={g.ox + (i % g.cols) * g.cell} y={g.oy + Math.floor(i / g.cols) * g.cell} width={g.size} height={g.size} rx={1} className={lit.has(i) ? "fill-primary" : "fill-border"} />,
            )
          }
          return cells
        }}
      </Figure>
    </section>
  )
}

function Scorecard({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const th = "px-1.5 py-2 text-start text-sm font-semibold text-muted-foreground"
  return (
    <section id="order-score" className="flex scroll-mt-16 flex-col gap-4">
      <h2 className="text-balance text-2xl font-semibold leading-tight tracking-[-0.02em] sm:text-3xl">{t(copy.scoreHead)}</h2>
      <p className="leading-relaxed">{t(copy.scoreLead)}</p>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {FIGURES.map((f) => (
          <div key={f.n} className="flex flex-col gap-1">
            <span className={cn("text-3xl font-bold leading-tight", f.alarm && RED)} dir="ltr">
              {f.n}
            </span>
            <span className="text-sm text-muted-foreground">{t(f.text)}</span>
          </div>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b">
              <th className={th}>{t(copy.lane)}</th>
              <th className={th}>{t(copy.runs)}</th>
              <th className={th}>{t(copy.failed)}</th>
              <th className={th}>{t(copy.fail)}</th>
              <th className={th}>{t(copy.tokens)}</th>
              <th className={th}>{t(copy.notional)}</th>
            </tr>
          </thead>
          <tbody dir="ltr" className={lang === "ar" ? "text-end" : ""}>
            {LANE_ROWS.map((r) => (
              <tr key={r.lane} className="border-b">
                <td className="px-1.5 py-2">{r.lane}</td>
                <td className="px-1.5 py-2 tabular-nums">{r.runs}</td>
                <td className="min-w-16 px-1.5 py-2">
                  <div className="h-2 rounded-sm bg-muted">
                    <div className={cn("h-full rounded-sm", isAlarm(r.failPct) ? "bg-red-600 dark:bg-red-400" : "bg-primary")} style={{ width: `${r.failPct}%` }} />
                  </div>
                </td>
                <td className="px-1.5 py-2 tabular-nums">{r.failPct}%</td>
                <td className="px-1.5 py-2 tabular-nums">{r.tokens}</td>
                <td className="px-1.5 py-2 tabular-nums">{r.notional}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="rounded-e-lg border-s-4 border-red-600 bg-red-600/5 p-4 leading-relaxed dark:border-red-400 dark:bg-red-400/10">
        <strong className={RED}>{t(copy.fableHead)}</strong> {t(copy.fableBody)} <Ext url={issueUrl(260)}>kun#260</Ext> (P1).
      </div>
    </section>
  )
}

function Next({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  return (
    <section id="order-next" className="flex scroll-mt-16 flex-col gap-4">
      <h2 className="text-balance text-2xl font-semibold leading-tight tracking-[-0.02em] sm:text-3xl">{t(copy.nextHead)}</h2>
      <p className="leading-relaxed">{t(copy.nextLead)}</p>
      <p className="text-sm text-muted-foreground">{t(copy.owed)}</p>
      <ul className="flex flex-col gap-2">
        {ISSUES.map((i) => (
          <li key={i.n} className="flex items-baseline gap-3 border-b pb-2">
            <span className="w-16 shrink-0" dir="ltr">
              <Ext url={issueUrl(i.n)}>kun#{i.n}</Ext>
            </span>
            <span className="min-w-0 flex-1">{t(i.title)}</span>
            <span className={cn("shrink-0 rounded-full px-2 py-px text-xs", i.status === "owed" ? "bg-red-600/15 dark:bg-red-400/20" : "bg-muted")}>{t(copy.status[i.status])}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** A pale cobalt band, as the artifact alternates its sections; cards inside sit on the page colour. */
function Zone({ children }: { children: React.ReactNode }) {
  return <div className="bg-[#eef2ff] p-5 sm:p-8 dark:bg-[#131a33] [&_.rounded-lg]:bg-background">{children}</div>
}

/** The body of the docs page "The order chain": the page's own title and lead come from the guide's header. */
export default function OrderView({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  return (
    <div className="flex flex-col gap-12">
      <nav aria-label={lang === "ar" ? "الأقسام" : "Sections"} className="-mt-8 flex gap-x-5 gap-y-1.5 overflow-x-auto border-b bg-muted py-3 text-sm">
        {(Object.keys(copy.nav) as (keyof typeof copy.nav)[]).map((k) => (
          <a
            key={k}
            href={`#order-${k}`}
            className="flex-none text-muted-foreground transition-colors hover:text-primary"
            onClick={(e) => {
              e.preventDefault()
              document.getElementById(`order-${k}`)?.scrollIntoView({ behavior: "smooth" })
            }}
          >
            {t(copy.nav[k])}
          </a>
        ))}
      </nav>
      <section id="order-chain" className="flex scroll-mt-16 flex-col gap-4">
        <h2 className="text-balance text-2xl font-semibold leading-tight tracking-[-0.02em] sm:text-3xl">{t(copy.chainHead)}</h2>
        <p className="leading-relaxed">{t(copy.chainLead)}</p>
        <Chain lang={lang} />
      </section>
      <Zone>
        <Gate lang={lang} />
      </Zone>
      <Departments lang={lang} />
      <Zone>
        <Gabriel lang={lang} />
      </Zone>
      <Variants lang={lang} />
      <Zone>
        <Scorecard lang={lang} />
      </Zone>
      <Next lang={lang} />
    </div>
  )
}
