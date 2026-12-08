"use client"

// docs/order — "Orderchain": the explainer, in the guide's own plain language: text in a row, with outlined cards only for the steps of a drawing and the prompt sample, drawn in HTML so the
// Arabic page runs right to left by itself. Six sections in the order a request lives: the chain, the shape of the company, how
// that shape becomes context, the first message worked through, delegation (and a real plan), and the channels one box reaches.
// The facts and texts live in order-pure.ts and below; nothing here is geometry.
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { cn } from "@/lib/utils"

import { Card, Para, Plain } from "./cards"
import type { Text } from "./config"
import {
  ASK, barPct, CHANNELS, columnsOf, CONTEXT_EXAMPLE, CONTEXT_STEPS, contextLine, DEPTS, FIRST, LADDER, LANE_MODELS, LANES, PLAN_STEPS, prefaceLine, PROMPT_HEADS, rankScores, REPO_BLOCKS, RULES, SENDS, STATIONS, STEPS,
  type SendHow,
} from "./order-pure"

const copy = {
  chainHead: { en: "Seven stations, one loop", ar: "سبع محطات، حلقة واحدة" },
  chainLead: {
    en: "Every door uses the same gate. The ledger at the end teaches the gate new words, so the chain gets better the more it is used.",
    ar: "كل باب يستخدم البوابة نفسها. والسجل في النهاية يعلّم البوابة كلمات جديدة، فتتحسن السلسلة كلما استُخدمت.",
  },
  chainCap: {
    en: "Each station hands the work to the next exactly once. The dashed line is the learning loop: the ledger sends misroutes and new phrases back into the gate's vocabulary.",
    ar: "كل محطة تسلّم العمل للتالية مرة واحدة فقط. والخط المتقطع هو حلقة التعلم: يعيد السجل أخطاء التوجيه والعبارات الجديدة إلى مفردات البوابة.",
  },
  loop: { en: "learns new words and misroutes", ar: "يتعلم كلمات جديدة وأخطاء التوجيه" },

  shapeHead: { en: "The shape of the company", ar: "شكل الشركة" },
  shapeLead: {
    en: "Eight departments, twenty-one sub-departments and 92 formulas. Each department may touch only the repos its pack names, and each repo is cut into blocks. Everything the gate does later starts from this tree.",
    ar: "ثمانية أقسام وواحد وعشرون قسماً فرعياً و92 صيغة. كل قسم لا يلمس إلا المستودعات التي تذكرها حزمته، وكل مستودع مقسّم إلى بلوكات. وكل ما تفعله البوابة بعد ذلك يبدأ من هذه الشجرة.",
  },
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
  dagCap: {
    en: "A step starts only when the steps it comes after are closed. Each card names its lane; the card with a red dot carries the needs-owner label and waits for you. At most two steps run at once on this Mac.",
    ar: "لا تبدأ الخطوة إلا حين تُغلق الخطوات التي تسبقها. تذكر كل بطاقة مسارها؛ والبطاقة ذات النقطة الحمراء تحمل وسم «تحتاج المالك» وتنتظرك. وتعمل خطوتان على الأكثر معاً على هذا الجهاز.",
  },
  after: { en: "after", ar: "بعد" },
  mayTouch: { en: "may touch", ar: "تلمس" },
  tool: { en: "calls", ar: "يستدعي" },

  chHead: { en: "One box, every channel", ar: "صندوق واحد، كل القنوات" },
  chLead: {
    en: "The home chat box sends to Kun, to a coding agent, or to a chat site's seat. You can change the target on every send. Whatever you choose, the message first goes through the same gate, gets the same context line, and lands in the same ledger.",
    ar: "يرسل صندوق المحادثة الرئيسي إلى كُن، أو إلى وكيل برمجة، أو إلى مقعد موقع محادثة. ويمكنك تغيير الهدف مع كل إرسال. ومهما اخترت، تمر الرسالة أولاً بالبوابة نفسها، وتأخذ سطر السياق نفسه، وتصل إلى السجل نفسه.",
  },
  hubCap: {
    en: "The target changes per send; what every send passes through never does. Private work stays on Claude and never uses a fallback.",
    ar: "الهدف يتغير مع كل إرسال، أما ما يمر به كل إرسال فلا يتغير أبداً. والعمل الخاص يبقى على Claude ولا يستخدم بديلاً أبداً.",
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

const small = "text-xs text-muted-foreground"
const mono = "font-mono text-xs [overflow-wrap:anywhere]"

/** A thin grey line with a small head at the end side: the same arrow as the flowcharts. */
function Arrow() {
  return (
    <div className="flex w-8 shrink-0 items-center self-center" aria-hidden>
      <div className="h-px grow bg-muted-foreground/50" />
      <div className="size-0 border-y-[4px] border-s-[5px] border-y-transparent border-s-muted-foreground/60" />
    </div>
  )
}

const Label = ({ children }: { children: React.ReactNode }) => <p className={cn(small, "mb-1")}>{children}</p>

function Chain({ lang, onStation }: { lang: Locale; onStation?: (id: string) => void }) {
  const t = tr(lang === "ar")
  // Seven cards of 11rem and six arrows of 2rem: the loop runs from the middle of the last card back to the middle of the second.
  const mid = (k: number) => 5.5 + 13 * k
  return (
    <div className="flex flex-col">
      <div className="flex items-stretch">
        {STATIONS.map((s, i) => {
          const face = (
            <>
              <span className="block font-semibold">{t(s.name)}</span>
              <span className="mt-1 block text-muted-foreground">{t(s.note)}</span>
            </>
          )
          return (
            <div key={s.id} className="flex items-stretch">
              {i > 0 && <Arrow />}
              {onStation ? (
                <button type="button" onClick={() => onStation(`order-${s.id === "jibril" ? "gabriel" : s.id}`)} className="flex w-44 shrink-0 cursor-pointer flex-col items-start justify-start rounded-2xl border border-foreground/15 p-4 text-start text-sm leading-relaxed">
                  {face}
                </button>
              ) : (
                <Card className="w-44">{face}</Card>
              )}
            </div>
          )
        })}
      </div>
      <div className="relative mt-1 h-12" aria-hidden>
        <div className="absolute top-0 h-7 border-x border-b border-dashed border-muted-foreground/60" style={{ insetInlineStart: `${mid(1)}rem`, width: `${mid(6) - mid(1)}rem` }}>
          <span className="absolute -top-1 -start-[5px] size-0 border-x-[4.5px] border-b-[6px] border-x-transparent border-b-muted-foreground/70" />
        </div>
        <span className={cn(small, "absolute top-8")} style={{ insetInlineStart: `${mid(1)}rem` }}>
          {t(copy.loop)}
        </span>
      </div>
    </div>
  )
}

function Shape({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  return (
    <div className="flex flex-col gap-4">
      <div>
        <Label>{t(copy.colDept)}</Label>
        <div className="flex gap-4">
          {DEPTS.map((d) => (
            <Plain key={d.id} className="w-52">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold">{d.id}</span>
                <span className={small}>
                  {d.formulas} {t(copy.formulas)}
                </span>
              </div>
              <p className="mt-1 text-muted-foreground">{d.subs.join(" · ")}</p>
              <p className="mt-2">
                <span className={small}>{t(copy.mayTouch)}</span> {d.repos.join(" · ")}
              </p>
            </Plain>
          ))}
        </div>
      </div>
      <div>
        <Label>{t(copy.colRepo)}</Label>
        <div className="flex gap-4">
          {REPO_BLOCKS.map((r) => (
            <Plain key={r.repo} className="w-52">
              <span className="block font-semibold">{r.repo}</span>
              <span className="block text-muted-foreground">{r.count ? `${r.count} ${t(copy.blocks)}` : t(copy.noBlocks)}</span>
              <span className={cn(small, "mt-1 block")}>{r.samples.join(" · ")}</span>
            </Plain>
          ))}
        </div>
      </div>
    </div>
  )
}

function Context({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const c = CONTEXT_EXAMPLE
  return (
    <>
      {CONTEXT_STEPS.map((s, i) => (
        <Plain key={s.id} className="w-72">
          <h3 className="font-semibold">
            <span className="me-1.5 text-muted-foreground">{i + 1}</span>
            {t(s.name)}
          </h3>
          <p className="mt-1 text-muted-foreground">{t(s.what)}</p>
          <div className="mt-3 flex flex-col gap-1" dir="ltr">
            <span className={small}>{t(copy.ctxFrom)}</span>
            <code className={mono}>{s.from}</code>
            <span className={cn(small, "mt-1")}>{t(copy.ctxNow)}</span>
            <span>{s.value}</span>
          </div>
        </Plain>
      ))}
      <Plain className="w-72">
        <Label>{t(copy.ctxLineHead)}</Label>
        <div dir="ltr" className={cn(mono, "whitespace-pre-wrap")}>
          {contextLine(c.dept, c.sub, c.repo, c.block, c.path)}
        </div>
        <div className="mt-4">
          <Label>{t(copy.ctxPrefaceHead)}</Label>
          <div dir="ltr" className={mono}>
            {prefaceLine(c.repo, c.dept)}
          </div>
        </div>
      </Plain>
      <Para>{t(copy.ctxCap)}</Para>
    </>
  )
}

function FirstMessage({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const ar = lang === "ar"
  const heads = ar ? PROMPT_HEADS.ar : PROMPT_HEADS.en
  const ranked = rankScores(FIRST.scores)
  const rows: { k: string; h: Text; b?: Text; body?: React.ReactNode }[] = [
    { k: "1", h: copy.youTyped, body: <p dir="ltr" className="font-medium">“{FIRST.text}”</p> },
    { k: "2", h: copy.s2, b: copy.s2b },
    {
      k: "3",
      h: copy.s3,
      b: copy.s3b,
      body: (
        <div dir="ltr" className="flex flex-col gap-1">
          {ranked.map(([d, v]) => (
            <div key={d} className={cn("grid grid-cols-[5rem_minmax(0,1fr)_1rem] items-center gap-2 text-xs", d === FIRST.pick.dept && "font-semibold")}>
              <span>{d}</span>
              <div className="h-2 rounded-sm bg-foreground/10">
                <div className="h-full rounded-sm bg-foreground/70" style={{ width: `${barPct(v)}%` }} />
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
    <>
      <Plain className="w-64">
        <Label>{t(copy.rulesHead)}</Label>
        <ul className="flex flex-col gap-3">
          {RULES.map((r) => (
            <li key={r.n}>
              <span className="block text-xl font-semibold leading-none" dir="ltr">
                {r.n}
              </span>
              <span className="text-muted-foreground">{t(r.text)}</span>
            </li>
          ))}
        </ul>
      </Plain>
      {rows.map((r) => (
        <div key={r.k} className="flex items-start">
          <Plain className="w-60">
            <h3 className="flex items-baseline gap-2 font-semibold">
              <span className="text-muted-foreground" dir="ltr">
                {r.k}
              </span>
              {t(r.h)}
            </h3>
            {r.body && <div className="mt-2">{r.body}</div>}
            {r.b && <p className="mt-2 text-muted-foreground">{t(r.b)}</p>}
          </Plain>
        </div>
      ))}
      <Card className="w-[26rem]">
        <h3 className="mb-2 font-semibold">{t(copy.promptHead)}</h3>
        <div className="flex flex-col gap-3 font-mono text-xs leading-relaxed" dir={ar ? "rtl" : "ltr"}>
          {FIRST.prompt.map((sec, i) => (
            <div key={i}>
              <div className="font-semibold">## {heads[i]}</div>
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
        <p className={cn(small, "mt-3")}>{t(copy.promptCap)}</p>
        <p className={cn(small, "mt-1")}>{t(copy.exampleNote)}</p>
      </Card>
    </>
  )
}

function Delegation({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  return (
    <>
      {PLAN_STEPS.map((s) => (
        <Plain key={s.n} className="w-64">
          <h3 className="flex items-baseline gap-2 font-semibold">
            <span className="text-muted-foreground" dir="ltr">
              {s.n}
            </span>
            {t(s.who)}
          </h3>
          <p className="mt-2">
            <span className={small}>{t(copy.tool)}</span> <code dir="ltr" className={mono}>{s.tool}</code>
          </p>
          <p className="mt-1 text-xs">{t(s.model)}</p>
          <p className="mt-2 text-muted-foreground">{t(s.note)}</p>
        </Plain>
      ))}
      <Plain className="w-56">
        <Label>{t(copy.lanesHead)}</Label>
        <ul className="flex flex-col gap-2" dir="ltr">
          {LANE_MODELS.map((l) => (
            <li key={l.lanes}>
              <span className="block font-semibold">{l.lanes}</span>
              <span className="text-muted-foreground">{l.model}</span>
            </li>
          ))}
        </ul>
      </Plain>
    </>
  )
}

function Plan({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const cols = columnsOf(STEPS)
  return (
    <>
      <Para>
        <p>{t(copy.planLead)}</p>
        <p className="mt-2 font-semibold">“{t(ASK)}”</p>
      </Para>
      <div className="flex max-h-full items-stretch overflow-y-auto">
        {cols.map((c, i) => (
          <div key={i} className="flex items-stretch">
            {i > 0 && <Arrow />}
            <div className="flex flex-col justify-center gap-3">
              {c.map((s) => (
                <Card key={s.id} className="w-48 py-3">
                  <span className={cn(small, "block")} dir="ltr">
                    {s.id} · {s.lane}
                  </span>
                  <span className={cn("block", s.owner && "font-semibold")}>{t(s.title)}</span>
                  <span className={cn(small, "block")} dir="ltr">
                    {s.dept}
                  </span>
                  {s.dep.length > 0 && (
                    <span className={cn(small, "block")}>
                      {t(copy.after)} <span dir="ltr">{s.dep.join(", ")}</span>
                    </span>
                  )}
                  {s.owner && (
                    <span className="mt-1 flex items-center gap-1.5 text-xs">
                      <span aria-hidden className="size-2 rounded-full bg-red-600" />
                      {t(LANES.find((l) => l.id === "owner")!.label)}
                    </span>
                  )}
                </Card>
              ))}
            </div>
          </div>
        ))}
      </div>
      <Para>{t(copy.dagCap)}</Para>
    </>
  )
}

function Channels({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  return (
    <>
      <Card className="w-56 self-center">
        <span className={small}>{t(copy.hubTop)}</span>
        <span className="mt-1 block text-base font-semibold">{t(copy.hubBox)}</span>
        <span className={cn(small, "mt-2 block")}>{t(copy.hubBottom)}</span>
      </Card>
      <Arrow />
      <div className="flex flex-col gap-4">
        {CHANNELS.map((c) => (
          <Card key={c.id} className="w-72">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold">{t(c.title)}</span>
              <code dir="ltr" className={cn(mono, "text-muted-foreground")}>{c.form}</code>
            </div>
            <p className="mt-1 text-muted-foreground">{c.items.join(" · ")}</p>
          </Card>
        ))}
      </div>
      <Para>{t(copy.hubCap)}</Para>
    </>
  )
}


function Sends({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  return (
    <>
      {SENDS.map((s) => (
        <Plain key={s.n} className="w-56">
          <span className={small}>
            {t(copy.send)} <span dir="ltr">{s.n}</span>
          </span>
          <span className="block font-semibold">{t(s.name)}</span>
          <span className="block text-xs">{t(copy.how[s.how])}</span>
          {s.target && (
            <code dir="ltr" className={cn(mono, "block text-muted-foreground")}>
              {s.target}
            </code>
          )}
          <p className="mt-1 text-muted-foreground">{t(s.note)}</p>
        </Plain>
      ))}
      <Plain className="w-72">
        <p>{t(copy.pickDriver)}</p>
        <p className="mt-3">{t(copy.ladderHead)}</p>
        <ol className="mt-1 list-decimal ps-5" dir="ltr">
          {LADDER.map((l) => (
            <li key={l.en}>{lang === "ar" ? l.ar : l.en}</li>
          ))}
        </ol>
      </Plain>
    </>
  )
}

export interface OrderGroup {
  key: string
  head: Text
  lead?: Text
  body: React.ReactNode
}

/** The sections of the orderchain as groups: a heading, its lead as a paragraph, then its pieces. Delegation and the plan are two groups. */
export function orderGroups(lang: Locale, onStation?: (id: string) => void): OrderGroup[] {
  return [
    { key: "chain", head: copy.chainHead, lead: copy.chainLead, body: <><Chain lang={lang} onStation={onStation} /><Para>{tr(lang === "ar")(copy.chainCap)}</Para></> },
    { key: "shape", head: copy.shapeHead, lead: copy.shapeLead, body: <><Shape lang={lang} /><Para>{tr(lang === "ar")(copy.shapeCap)}</Para></> },
    { key: "context", head: copy.ctxHead, lead: copy.ctxLead, body: <Context lang={lang} /> },
    { key: "first", head: copy.firstHead, lead: copy.firstLead, body: <FirstMessage lang={lang} /> },
    { key: "delegation", head: copy.delHead, lead: copy.delLead, body: <Delegation lang={lang} /> },
    { key: "plan", head: copy.planHead, body: <Plan lang={lang} /> },
    { key: "channels", head: copy.chHead, lead: copy.chLead, body: <Channels lang={lang} /> },
    { key: "sends", head: copy.sendsHead, body: <Sends lang={lang} /> },
  ]
}
