"use client"

// docs/order — "Orderchain": the explainer drawn inside the guide. Six sections in the order a request lives:
// the chain, the shape of the company, how that shape becomes context, the first message worked through, delegation, and
// the channels one box reaches. The drawings are inline SVG sized from the measured box (ResizeObserver), coloured with the
// app's tokens; the lane colours are a small fixed set that reads in light and dark. Edges are straight, square-cornered
// segments. No motion. Figures stay LTR (dir="ltr"); the words in them are translated. Geometry and data live in order-pure.ts.
import { useEffect, useRef, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { cn } from "@/lib/utils"

import {
  barPct, CHAIN_BREAK, chainLayout, CHANNELS, CONTEXT_EXAMPLE, CONTEXT_STEPS, contextLine, dagLayout, DEPTS, FIRST, HUB_BREAK, hubLayout, LADDER, LANE_MODELS, LANES, PLAN_STEPS, prefaceLine, PROMPT_HEADS, rankScores, REPO_BLOCKS, RULES,
  SENDS, shapeLayout, SHAPE_BREAK, STATIONS, STEPS, ASK, wrapText,
  type Lane, type SendHow,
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

const copy = {
  chainHead: { en: "Seven stations, one loop", ar: "سبع محطات، حلقة واحدة" },
  chainLead: {
    en: "Every door uses the same gate. The ledger at the end teaches the gate new words, so the chain gets better the more it is used.",
    ar: "كل باب يستخدم البوابة نفسها. والسجل في النهاية يعلّم البوابة كلمات جديدة، فتتحسن السلسلة كلما استُخدمت.",
  },
  chainAlt: { en: "The chain: doors, gate, prompt, Gabriel, department, steps, ledger, with the ledger feeding back into the gate", ar: "السلسلة: الأبواب، البوابة، الطلب، جبريل، القسم، الخطوات، السجل، والسجل يعود إلى البوابة" },
  chainCap: {
    en: "Each station hands the work to the next exactly once. The dashed line is the learning loop: the ledger sends misroutes and new phrases back into the gate's vocabulary.",
    ar: "كل محطة تسلّم العمل للتالية مرة واحدة فقط. والخط المتقطع هو حلقة التعلم: يعيد السجل أخطاء التوجيه والعبارات الجديدة إلى مفردات البوابة.",
  },
  loop: { en: "learns new words and misroutes", ar: "يتعلم كلمات جديدة وأخطاء التوجيه" },

  shapeHead: { en: "The shape of the company", ar: "شكل الشركة" },
  shapeLead: {
    en: "Eight departments, twenty sub-departments and 92 formulas. Each department may touch only the repos its pack names, and each repo is cut into blocks. Everything the gate does later starts from this tree.",
    ar: "ثمانية أقسام وعشرون قسماً فرعياً و92 صيغة. كل قسم لا يلمس إلا المستودعات التي تذكرها حزمته، وكل مستودع مقسّم إلى بلوكات. وكل ما تفعله البوابة بعد ذلك يبدأ من هذه الشجرة.",
  },
  shapeAlt: { en: "Eight departments with their sub-departments, joined by lines to the repos they may touch, each repo with its block count", ar: "ثمانية أقسام مع أقسامها الفرعية، موصولة بخطوط بالمستودعات التي يحق لها لمسها، ولكل مستودع عدد بلوكاته" },
  shapeCap: {
    en: "A sub-department is data inside its parent's pack, not an agent. A block is a folder an agent can be pointed at; the counts come from the kun index, and catalog is not in it yet.",
    ar: "القسم الفرعي بيانات داخل حزمة أمّه، وليس وكيلاً. والبلوك مجلد يمكن توجيه وكيل إليه؛ والأعداد من فهرس kun، ومستودع catalog ليس فيه بعد.",
  },
  colDept: { en: "Departments and subs", ar: "الأقسام والأقسام الفرعية" },
  colRepo: { en: "Repos and blocks", ar: "المستودعات والبلوكات" },
  blocks: { en: "blocks", ar: "بلوك" },
  noBlocks: { en: "0 blocks indexed", ar: "لا بلوكات في الفهرس" },
  formulas: { en: "formulas", ar: "صيغة" },

  ctxHead: { en: "How the shape becomes context", ar: "كيف يصبح الشكل سياقاً" },
  ctxLead: {
    en: "A run never sees the whole company. Four choices narrow it down, and each one is read from a real file. The result is two short lines that travel with your prompt.",
    ar: "لا يرى التشغيل الشركة كلها. أربعة اختيارات تضيّق الرؤية، وكل واحد يُقرأ من ملف حقيقي. والنتيجة سطران قصيران يسافران مع طلبك.",
  },
  ctxFrom: { en: "read from", ar: "يُقرأ من" },
  ctxNow: { en: "in the example", ar: "في المثال" },
  ctxLineHead: { en: "On every send, above your prompt", ar: "مع كل إرسال، فوق طلبك" },
  ctxPrefaceHead: { en: "On a new chat only, before it", ar: "في المحادثة الجديدة فقط، قبله" },
  ctxCap: {
    en: "Both lines are built in chat/rust.rs from the four choices. If the sub or the block is missing, that part is simply left out.",
    ar: "السطران يُبنيان في chat/rust.rs من الاختيارات الأربعة. وإن غاب القسم الفرعي أو البلوك سقط ذلك الجزء ببساطة.",
  },

  firstHead: { en: "The first message, computed", ar: "الرسالة الأولى، محسوبة" },
  firstLead: {
    en: "One real message, from your keystroke to the standard prompt. Nothing here is a guess: the gate adds up points, the rules pick, and a template fills five headings. The numbers below come from a run of the real gate on the live packs, and a test re-runs it to keep this page honest.",
    ar: "رسالة حقيقية واحدة، من ضغطتك إلى الطلب القياسي. لا شيء هنا تخمين: تجمع البوابة النقاط، وتختار القواعد، ويملأ قالب خمسة عناوين. والأرقام أدناه من تشغيل البوابة الحقيقية على الحزم الحية، واختبار يعيد تشغيلها ليبقى هذا الشرح صادقاً.",
  },
  youTyped: { en: "You typed", ar: "كتبتَ" },
  s2: { en: "Corrected", ar: "التصحيح" },
  s2b: { en: "unchanged: the dictionary found no typo", ar: "بلا تغيير: لم يجد القاموس خطأً" },
  s3: { en: "Scored", ar: "الحساب" },
  s3b: {
    en: "“mobile” is a word of tech's sub-department mobile: 3 points. “admission” and “form” earn nothing, because no pack keyword names them.",
    ar: "«mobile» كلمة من القسم الفرعي mobile في tech: 3 نقاط. أما «admission» و«form» فلا تكسبان شيئاً، لأن لا كلمة مفتاحية في الحزم تسمّيهما.",
  },
  s4: { en: "Picked", ar: "الاختيار" },
  s4b: { en: "tech: the winner has 3 points (needs 2) and leads by 3 (needs 1). Sub-department: mobile.", ar: "tech: للفائز 3 نقاط (يلزم 2) ويتقدم بـ3 (يلزم 1). القسم الفرعي: mobile." },
  s5: { en: "Formula", ar: "الصيغة" },
  s5b: { en: "No trigger phrase matched, so the tech pack's default route runs: plan, on the judge lane.", ar: "لم تطابق أي عبارة تشغيل، فيعمل المسار الافتراضي لحزمة tech: خطة، على مسار الحكم." },
  s6: { en: "Category", ar: "الفئة" },
  s6b: { en: "debugging. One thing is missing and is marked: what fails and how it shows.", ar: "debugging. وينقص شيء واحد وهو معلَّم: ما الذي يفشل وكيف يظهر." },
  s7: { en: "Refine", ar: "إعادة الصياغة" },
  s7b: { en: "skipped: three words or more and a clear department, so the text is not loose.", ar: "تُخطّى: ثلاث كلمات فأكثر وقسم واضح، فالنص ليس فضفاضاً." },
  s8: { en: "Ledger", ar: "السجل" },
  s8b: { en: "one line is written with the time each stage took.", ar: "يُكتب سطر واحد مع الزمن الذي استغرقته كل مرحلة." },
  pickWins: { en: "picked", ar: "المختار" },
  promptHead: { en: "The standard prompt it became", ar: "الطلب القياسي الذي صار إليه" },
  promptCap: {
    en: "Five headings, always the same: Task, Context, References, Constraints, Deliverable. The Arabic version swaps the headings and labels; the pack's own lines are shown here translated.",
    ar: "خمسة عناوين ثابتة دائماً: المهمة والسياق والمراجع والقيود والمُخرَج. والنسخة العربية تبدّل العناوين والوسوم؛ وسطور الحزمة نفسها معروضة هنا مترجمة.",
  },
  rulesHead: { en: "The weights the gate uses", ar: "الأوزان التي تستخدمها البوابة" },
  exampleNote: { en: "The message is in English; Arabic messages go through the same steps.", ar: "الرسالة بالإنجليزية؛ والرسائل العربية تمر بالخطوات نفسها." },

  delHead: { en: "Delegation, step by step", ar: "التفويض، خطوة بخطوة" },
  delLead: {
    en: "A big ask is split once, checked by rules, opened as issues, and then run one step at a time. Each row says who acts, what is called, and which model answers. Most rows need no model at all.",
    ar: "يُقسَّم الطلب الكبير مرة واحدة، وتفحصه القواعد، ويُفتح قضايا، ثم يُنفَّذ خطوة بخطوة. كل صف يقول من يتصرف، وما الذي يُستدعى، وأي نموذج يجيب. ومعظم الصفوف لا تحتاج نموذجاً أصلاً.",
  },
  lanesHead: { en: "The lanes behind step 4", ar: "المسارات خلف الخطوة 4" },
  planHead: { en: "A real plan: the Ramadan banner", ar: "خطة حقيقية: لافتة رمضان" },
  planLead: {
    en: "This is the plan Gabriel made for one test ask (a dry run, nothing was opened).",
    ar: "هذه الخطة التي وضعها جبريل لطلب تجريبي (تشغيل تجريبي، لم يُفتح شيء).",
  },
  dagAlt: { en: "Eight steps in five columns from discount terms to publishing; the publish step waits for the owner", ar: "ثماني خطوات في خمسة أعمدة من شروط الخصم إلى النشر؛ وخطوة النشر تنتظر المالك" },
  dagCap: {
    en: "Read left to right: a step starts only when the steps pointing at it are closed. Colour is the model lane the step runs on. The red step carries the needs-owner label and waits for you. At most two steps run at once on this Mac.",
    ar: "اقرأ من اليسار إلى اليمين: لا تبدأ الخطوة إلا حين تُغلق الخطوات التي تشير إليها. اللون هو مسار النموذج الذي تعمل عليه الخطوة. الخطوة الحمراء تحمل وسم «تحتاج المالك» وتنتظرك. وتعمل خطوتان على الأكثر معاً على هذا الجهاز.",
  },
  tool: { en: "calls", ar: "يستدعي" },

  chHead: { en: "One box, every channel", ar: "صندوق واحد، كل القنوات" },
  chLead: {
    en: "The home chat box sends to Kun, to a coding agent, or to a chat site's seat. You can change the target on every send. Whatever you choose, the message first goes through the same gate, gets the same context line, and lands in the same ledger.",
    ar: "يرسل صندوق المحادثة الرئيسي إلى كُن، أو إلى وكيل برمجة، أو إلى مقعد موقع محادثة. ويمكنك تغيير الهدف مع كل إرسال. ومهما اخترت، تمر الرسالة أولاً بالبوابة نفسها، وتأخذ سطر السياق نفسه، وتصل إلى السجل نفسه.",
  },
  hubAlt: { en: "The home chat box inside a ring of gate, context and ledger, with lines to Kun, to six coding agents and to four web seats", ar: "صندوق المحادثة الرئيسي داخل حلقة من البوابة والسياق والسجل، وخطوط إلى كُن وإلى ستة وكلاء برمجة وأربعة مقاعد ويب" },
  hubCap: {
    en: "The target changes per send; the ring around the box never does. Private work stays on Claude and never uses a fallback.",
    ar: "الهدف يتغير مع كل إرسال، أما الحلقة حول الصندوق فلا تتغير أبداً. والعمل الخاص يبقى على Claude ولا يستخدم بديلاً أبداً.",
  },
  hubTop: { en: "Every send passes", ar: "كل إرسال يمر بـ" },
  hubBox: { en: "Home chat box", ar: "صندوق المحادثة" },
  hubBottom: { en: "gate · context · ledger", ar: "البوابة · السياق · السجل" },
  sendsHead: { en: "Seven sends", ar: "سبعة إرسالات" },
  send: { en: "send", ar: "إرسال" },
  how: {
    picker: { en: "picked in the box", ar: "اختير في الصندوق" },
    words: { en: "named in your words", ar: "سُمّي في كلماتك" },
    fallback: { en: "found by the ladder", ar: "وجده السلّم" },
    any: { en: "any of these", ar: "أي منها" },
  } as Record<SendHow, { en: string; ar: string }>,
  pickDriver: {
    en: "Which driver runs: a profile that locks it wins, then the one requested for this send, then the one saved.",
    ar: "أي مشغّل يعمل: الملف الذي يقفله يغلب، ثم المطلوب لهذا الإرسال، ثم المحفوظ.",
  },
  ladderHead: { en: "When the chosen driver is unavailable, the ladder tries, in order:", ar: "حين لا يتوفر المشغّل المختار، يجرّب السلّم بالترتيب:" },
} as const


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

/** A drawing: a box of the given height whose SVG is drawn from the measured size. Always LTR. */
function Figure({
  label,
  heights,
  caption,
  narrow = 600,
  children,
}: {
  label: string
  heights: [number, number]
  caption: string
  /** Below this width the second height is used. */
  narrow?: number
  children: (w: number, h: number) => React.ReactNode
}) {
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  return (
    <figure className="m-0 flex flex-col gap-2" dir="ltr">
      <div ref={ref} className="relative w-full" style={{ height: w > 0 && w < narrow ? heights[1] : heights[0] }}>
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

/** The page each station of the drawn chain opens (Gabriel's station id is jibril; its page is order-gabriel). */
const stationPage = (id: string) => `order-${id === "jibril" ? "gabriel" : id}`

function Chain({ lang, onStation }: { lang: Locale; onStation?: (id: string) => void }) {
  const t = tr(lang === "ar")
  return (
    <Figure label={t(copy.chainAlt)} heights={[296, 940]} narrow={CHAIN_BREAK} caption={t(copy.chainCap)}>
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
              const note = wrapText(t(s.note), Math.max(10, Math.floor((b.w - (L.vertical ? 28 : 20)) / 6.8)))
              const nx = L.vertical ? b.x + 14 : b.x + b.w / 2
              const anchor = L.vertical ? "start" : "middle"
              return (
                <g
                  key={s.id}
                  {...(onStation && {
                    role: "link",
                    tabIndex: 0,
                    className: "cursor-pointer",
                    onClick: () => onStation(stationPage(s.id)),
                    onKeyDown: (e: React.KeyboardEvent) => {
                      if (e.key === "Enter") onStation(stationPage(s.id))
                    },
                  })}
                >
                  <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={10} className={s.hot ? "fill-primary stroke-none" : "fill-muted stroke-border"} />
                  <text x={nx} y={b.y + (L.vertical ? 24 : 32)} textAnchor={anchor} fontSize={15} fontWeight={600} className={s.hot ? "fill-primary-foreground" : "fill-foreground"}>
                    {t(s.name)}
                  </text>
                  <text textAnchor={anchor} fontSize={12} className={s.hot ? "fill-primary-foreground" : "fill-muted-foreground"}>
                    {note.map((l, k) => (
                      <tspan key={k} x={nx} y={b.y + (L.vertical ? 44 : 60) + k * 16}>
                        {l}
                      </tspan>
                    ))}
                  </text>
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
              <path d={L.loop} fill="none" stroke="currentColor" strokeWidth={1.6} strokeDasharray="5 5" strokeLinejoin="miter" strokeLinecap="butt" markerEnd="url(#order-arrow)" />
              <text x={L.loopLabel.x} y={L.loopLabel.y} textAnchor={L.vertical ? "end" : "middle"} fontSize={13} className="fill-primary" style={halo}>
                {t(copy.loop)}
              </text>
            </g>
          </>
        )
      }}
    </Figure>
  )
}

/** A pale cobalt band, as the artifact alternates its sections; cards inside sit on the page colour. */
function Zone({ children }: { children: React.ReactNode }) {
  return <div className="bg-[#eef2ff] p-5 @min-[40rem]:p-8 dark:bg-[#131a33] [&_.rounded-lg]:bg-background">{children}</div>
}

const H2 = "text-balance text-2xl font-semibold leading-tight tracking-[-0.02em] @min-[40rem]:text-3xl"
const CODE = "rounded-md border bg-muted px-3 py-2 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap"

function Shape({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  return (
    <section id="order-shape" className="flex scroll-mt-16 flex-col gap-4">
      <h2 className={H2}>{t(copy.shapeHead)}</h2>
      <p className="leading-relaxed">{t(copy.shapeLead)}</p>
      <Figure label={t(copy.shapeAlt)} heights={[600, 1100]} narrow={SHAPE_BREAK} caption={t(copy.shapeCap)}>
        {(w, h) => {
          const L = shapeLayout(w, h)
          return (
            <>
              <text x={L.heads.depts.x} y={L.heads.depts.y} fontSize={12} className="fill-muted-foreground">
                {t(copy.colDept)}
              </text>
              <text x={L.heads.repos.x} y={L.heads.repos.y} fontSize={12} className="fill-muted-foreground">
                {t(copy.colRepo)}
              </text>
              {L.edges.map((e) => (
                <path key={`${e.dept}-${e.repo}`} d={e.d} fill="none" strokeWidth={1.2} strokeLinejoin="miter" className="stroke-muted-foreground/50" />
              ))}
              {DEPTS.map((d, i) => {
                const b = L.depts[i]
                const max = Math.max(12, Math.floor((b.w - 24) / 6.2))
                const subs = wrapText(d.subs.join(" · "), max).slice(0, 2)
                return (
                  <g key={d.id}>
                    <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={8} className="fill-muted stroke-border" />
                    <text x={b.x + 12} y={b.y + 20} fontSize={14} fontWeight={600} className="fill-foreground">
                      {d.id}
                    </text>
                    <text x={b.x + b.w - 12} y={b.y + 20} fontSize={11} textAnchor="end" className="fill-muted-foreground">
                      {d.formulas} {t(copy.formulas)}
                    </text>
                    {subs.map((l, k) => (
                      <text key={k} x={b.x + 12} y={b.y + 38 + k * 15} fontSize={12} className="fill-muted-foreground">
                        {l}
                      </text>
                    ))}
                    {L.vertical && (
                      <text x={b.x + 12} y={b.y + 38 + subs.length * 15} fontSize={12} className="fill-foreground">
                        → {d.repos.join(" · ")}
                      </text>
                    )}
                  </g>
                )
              })}
              {REPO_BLOCKS.map((r, i) => {
                const b = L.repos[i]
                const max = Math.max(12, Math.floor((b.w - 24) / 6.2))
                const samples = wrapText(r.samples.join(" · "), max).slice(0, 2)
                return (
                  <g key={r.repo}>
                    <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={8} className="fill-background stroke-primary" strokeWidth={1.5} />
                    <text x={b.x + 12} y={b.y + 20} fontSize={14} fontWeight={600} className="fill-foreground">
                      {r.repo}
                    </text>
                    <text x={b.x + 12} y={b.y + 38} fontSize={12} className="fill-primary">
                      {r.count ? `${r.count} ${t(copy.blocks)}` : t(copy.noBlocks)}
                    </text>
                    {samples.map((l, k) => (
                      <text key={k} x={b.x + 12} y={b.y + 55 + k * 15} fontSize={12} className="fill-muted-foreground">
                        {l}
                      </text>
                    ))}
                  </g>
                )
              })}
            </>
          )
        }}
      </Figure>
    </section>
  )
}

function Context({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const c = CONTEXT_EXAMPLE
  return (
    <section id="order-context" className="flex scroll-mt-16 flex-col gap-4">
      <h2 className={H2}>{t(copy.ctxHead)}</h2>
      <p className="leading-relaxed">{t(copy.ctxLead)}</p>
      <ol className="grid gap-3 @min-[40rem]:grid-cols-2 @min-[64rem]:grid-cols-4">
        {CONTEXT_STEPS.map((s, i) => (
          <li key={s.id} className="flex min-w-0 flex-col gap-2 rounded-lg border p-3.5">
            <div className="h-1.5 rounded-sm bg-muted" dir="ltr">
              <div className="h-full rounded-sm bg-primary" style={{ width: `${100 - i * 25}%` }} />
            </div>
            <h3 className="font-semibold">
              <span className="text-muted-foreground" dir="ltr">
                {i + 1}.{" "}
              </span>
              {t(s.name)}
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{t(s.what)}</p>
            <div className="mt-auto flex flex-col gap-1 text-xs" dir="ltr">
              <span className="text-muted-foreground">{t(copy.ctxFrom)}</span>
              <code className="break-words">{s.from}</code>
              <span className="mt-1 w-fit max-w-full rounded-full bg-muted px-2.5 py-0.5 text-sm break-words">
                {t(copy.ctxNow)}: {s.value}
              </span>
            </div>
          </li>
        ))}
      </ol>
      <div className="grid gap-3 @min-[48rem]:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h3 className="text-sm text-muted-foreground">{t(copy.ctxLineHead)}</h3>
          <div dir="ltr" className={CODE}>
            {contextLine(c.dept, c.sub, c.repo, c.block, c.path)}
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <h3 className="text-sm text-muted-foreground">{t(copy.ctxPrefaceHead)}</h3>
          <div dir="ltr" className={CODE}>
            {prefaceLine(c.repo, c.dept)}
          </div>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">{t(copy.ctxCap)}</p>
    </section>
  )
}

function FirstMessage({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const ar = lang === "ar"
  const heads = ar ? PROMPT_HEADS.ar : PROMPT_HEADS.en
  const ranked = rankScores(FIRST.scores)
  const rows: { k: string; h: { en: string; ar: string }; b?: { en: string; ar: string }; body?: React.ReactNode }[] = [
    { k: "1", h: copy.youTyped, body: <p dir="ltr" className="font-medium">“{FIRST.text}”</p> },
    { k: "2", h: copy.s2, b: copy.s2b },
    {
      k: "3",
      h: copy.s3,
      b: copy.s3b,
      body: (
        <div dir="ltr" className="flex flex-col gap-1">
          {ranked.map(([d, v]) => (
            <div key={d} className={cn("grid grid-cols-[5.5rem_minmax(0,1fr)_1.5rem] items-center gap-2 text-sm", d === FIRST.pick.dept && "font-semibold")}>
              <span>{d}</span>
              <div className="h-2.5 rounded-sm bg-muted">
                <div className={cn("h-full rounded-sm", d === FIRST.pick.dept ? "bg-primary" : "bg-muted-foreground/60")} style={{ width: `${barPct(v)}%` }} />
              </div>
              <span className="text-end tabular-nums">{v}</span>
            </div>
          ))}
        </div>
      ),
    },
    { k: "4", h: copy.s4, b: copy.s4b },
    { k: "5", h: copy.s5, b: copy.s5b },
    { k: "6", h: copy.s6, b: copy.s6b },
    { k: "7", h: copy.s7, b: copy.s7b },
    { k: "8", h: copy.s8, b: copy.s8b },
  ]
  return (
    <section id="order-first" className="flex scroll-mt-16 flex-col gap-4">
      <h2 className={H2}>{t(copy.firstHead)}</h2>
      <p className="leading-relaxed">{t(copy.firstLead)}</p>
      <h3 className="text-sm text-muted-foreground">{t(copy.rulesHead)}</h3>
      <div className="grid grid-cols-2 gap-3 @min-[40rem]:grid-cols-4">
        {RULES.map((r) => (
          <div key={r.n} className="flex flex-col gap-1 border-t-2 border-primary pt-2">
            <span className="text-2xl font-bold leading-none" dir="ltr">
              {r.n}
            </span>
            <span className="text-sm text-muted-foreground">{t(r.text)}</span>
          </div>
        ))}
      </div>
      <div className="grid gap-4 @min-[64rem]:grid-cols-2">
        <ol className="flex min-w-0 flex-col gap-3">
          {rows.map((r) => (
            <li key={r.k} className="flex min-w-0 flex-col gap-1.5 rounded-lg border p-3.5">
              <h3 className="flex items-baseline gap-2 font-semibold">
                <span className="text-muted-foreground" dir="ltr">
                  {r.k}
                </span>
                {t(r.h)}
              </h3>
              {r.body}
              {r.b && <p className="text-sm leading-relaxed text-muted-foreground">{t(r.b)}</p>}
            </li>
          ))}
        </ol>
        <div className="flex min-w-0 flex-col gap-2">
          <h3 className="font-semibold">{t(copy.promptHead)}</h3>
          <div className="flex flex-col gap-3 rounded-lg border p-3.5 font-mono text-xs leading-relaxed" dir={ar ? "rtl" : "ltr"}>
            {FIRST.prompt.map((sec, i) => (
              <div key={i} className="min-w-0">
                <div className="font-semibold text-primary">## {heads[i]}</div>
                {sec.lines.map((l, k) => (
                  <div key={k} dir="auto" className="break-words">
                    {t(l)}
                  </div>
                ))}
              </div>
            ))}
            <div dir="auto" className="text-muted-foreground">
              {t(FIRST.restate)}
            </div>
          </div>
          <p className="text-sm text-muted-foreground">{t(copy.promptCap)}</p>
          <p className="text-sm text-muted-foreground">{t(copy.exampleNote)}</p>
        </div>
      </div>
    </section>
  )
}

function Delegation({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  return (
    <section id="order-delegation" className="flex scroll-mt-16 flex-col gap-4">
      <h2 className={H2}>{t(copy.delHead)}</h2>
      <p className="leading-relaxed">{t(copy.delLead)}</p>
      <ol className="flex flex-col gap-3">
        {PLAN_STEPS.map((s) => (
          <li key={s.n} className="grid grid-cols-[2rem_minmax(0,1fr)] items-start gap-3 rounded-lg border p-3.5">
            <span className="flex size-8 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground" dir="ltr">
              {s.n}
            </span>
            <div className="flex min-w-0 flex-col gap-1.5">
              <h3 className="font-semibold">{t(s.who)}</h3>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted-foreground">{t(copy.tool)}</span>
                <code dir="ltr" className="max-w-full rounded-md bg-muted px-2 py-0.5 text-xs break-words">
                  {s.tool}
                </code>
                <span className="rounded-full border px-2.5 py-0.5 text-xs">{t(s.model)}</span>
              </div>
              <p className="text-sm leading-relaxed text-muted-foreground">{t(s.note)}</p>
            </div>
          </li>
        ))}
      </ol>
      <h3 className="text-sm text-muted-foreground">{t(copy.lanesHead)}</h3>
      <div className="grid grid-cols-2 gap-3 @min-[40rem]:grid-cols-5" dir="ltr">
        {LANE_MODELS.map((l) => (
          <div key={l.lanes} className="flex flex-col gap-0.5 border-t-2 border-primary pt-2 text-sm">
            <span className="font-semibold">{l.lanes}</span>
            <span className="text-muted-foreground">{l.model}</span>
          </div>
        ))}
      </div>
      <h3 className="mt-2 text-xl font-semibold">{t(copy.planHead)}</h3>
      <p className="leading-relaxed">{t(copy.planLead)}</p>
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

const HOW_CLASS: Record<SendHow, string> = { picker: "bg-muted", words: "bg-primary/15", fallback: "bg-red-600/15 dark:bg-red-400/20", any: "bg-muted" }

function Channels({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  return (
    <section id="order-channels" className="flex scroll-mt-16 flex-col gap-4">
      <h2 className={H2}>{t(copy.chHead)}</h2>
      <p className="leading-relaxed">{t(copy.chLead)}</p>
      <Figure label={t(copy.hubAlt)} heights={[380, 520]} narrow={HUB_BREAK} caption={t(copy.hubCap)}>
        {(w, h) => {
          const L = hubLayout(w, h)
          return (
            <>
              <defs>
                <marker id="order-hub-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M0,0L10,5L0,10z" className="fill-muted-foreground" />
                </marker>
              </defs>
              <rect x={L.ring.x} y={L.ring.y} width={L.ring.w} height={L.ring.h} rx={12} fill="none" strokeWidth={1.6} strokeDasharray="5 5" strokeLinejoin="miter" className="stroke-primary" />
              <text x={L.ringTop.x} y={L.ringTop.y} textAnchor="middle" fontSize={12} className="fill-muted-foreground">
                {t(copy.hubTop)}
              </text>
              <text x={L.ringBottom.x} y={L.ringBottom.y} textAnchor="middle" fontSize={12} fontWeight={600} className="fill-primary">
                {t(copy.hubBottom)}
              </text>
              <rect x={L.composer.x} y={L.composer.y} width={L.composer.w} height={L.composer.h} rx={10} className="fill-primary stroke-none" />
              <text x={L.composer.x + L.composer.w / 2} y={L.composer.y + L.composer.h / 2 + 5} textAnchor="middle" fontSize={15} fontWeight={600} className="fill-primary-foreground">
                {t(copy.hubBox)}
              </text>
              {L.groups.map((g) => (
                <path key={g.id} d={g.d} fill="none" strokeWidth={1.4} strokeLinejoin="miter" className="stroke-muted-foreground" markerEnd="url(#order-hub-arrow)" />
              ))}
              {L.groups.map((g, i) => {
                const c = CHANNELS[i]
                const max = Math.max(12, Math.floor((g.box.w - 24) / 6.4))
                const lines = wrapText(c.items.join(" · "), max)
                return (
                  <g key={c.id}>
                    <rect x={g.box.x} y={g.box.y} width={g.box.w} height={g.box.h} rx={10} className="fill-muted stroke-border" />
                    <text x={g.box.x + 12} y={g.box.y + 22} fontSize={14} fontWeight={600} className="fill-foreground">
                      {t(c.title)}
                    </text>
                    <text x={g.box.x + g.box.w - 12} y={g.box.y + 22} fontSize={11} textAnchor="end" fontFamily="ui-monospace, monospace" className="fill-muted-foreground">
                      {c.form}
                    </text>
                    {lines.map((l, k) => (
                      <text key={k} x={g.box.x + 12} y={g.box.y + 42 + k * 16} fontSize={12} className="fill-muted-foreground">
                        {l}
                      </text>
                    ))}
                  </g>
                )
              })}
            </>
          )
        }}
      </Figure>
      <h3 className="text-xl font-semibold">{t(copy.sendsHead)}</h3>
      <div className="grid gap-3 @min-[40rem]:grid-cols-2 @min-[64rem]:grid-cols-4">
        {SENDS.map((s) => (
          <div key={s.n} className="flex min-w-0 flex-col gap-1.5 rounded-lg border p-3.5">
            <span className="text-sm text-muted-foreground">
              {t(copy.send)} <span dir="ltr">{s.n}</span>
            </span>
            <span className="font-semibold">{t(s.name)}</span>
            <span className={cn("w-fit rounded-full px-2.5 py-0.5 text-xs", HOW_CLASS[s.how])}>{t(copy.how[s.how])}</span>
            {s.target && (
              <code dir="ltr" className="w-fit max-w-full text-xs break-words text-muted-foreground">
                {s.target}
              </code>
            )}
            <p className="text-sm leading-relaxed text-muted-foreground">{t(s.note)}</p>
          </div>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">{t(copy.pickDriver)}</p>
      <p className="text-sm text-muted-foreground">{t(copy.ladderHead)}</p>
      <ol className="flex flex-wrap gap-2 text-sm" dir="ltr">
        {LADDER.map((l, i) => (
          <li key={l.en} className="rounded-md bg-muted px-2.5 py-0.5">
            {i + 1}. {lang === "ar" ? l.ar : l.en}
          </li>
        ))}
      </ol>
    </section>
  )
}

/** The body of the docs page "Orderchain": the page's own title and lead come from the guide's header. */
export default function OrderView({ lang, onStation }: { lang: Locale; onStation?: (id: string) => void }) {
  const t = tr(lang === "ar")
  return (
    <div className="flex flex-col gap-12">
      <section id="order-chain" className="flex scroll-mt-16 flex-col gap-4">
        <h2 className={H2}>{t(copy.chainHead)}</h2>
        <p className="leading-relaxed">{t(copy.chainLead)}</p>
        <Chain lang={lang} onStation={onStation} />
      </section>
      <Zone>
        <Shape lang={lang} />
      </Zone>
      <Context lang={lang} />
      <Zone>
        <FirstMessage lang={lang} />
      </Zone>
      <Delegation lang={lang} />
      <Zone>
        <Channels lang={lang} />
      </Zone>
    </div>
  )
}
