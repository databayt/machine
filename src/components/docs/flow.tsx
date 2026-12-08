"use client"

// docs/flow — a flowchart for the guide in three plain shapes: a pill (start, end), a box (step) and a diamond (question). flow-pure.ts
// says which goes where; the outlines and lines are drawn from the cards' measured places, so it follows the reading direction by
// itself. The code that does a step is its `title`; a dot marks a gap or a plan, an end or a failure.
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { cn } from "@/lib/utils"

import type { FlowStep, Phase, Status, Text } from "./config"
import { layout, layoutPhases, type Edge, type Layout, type Node } from "./flow-pure"
import { ModelLine } from "./model-panel"
import { StepDialog } from "./step-dialog"
import type { StepDetail } from "./stations/chat-detail"

const WORDS: Record<Status, { en: string; ar: string; dot: string }> = {
  works: { en: "works", ar: "يعمل", dot: "bg-green-600" },
  gap: { en: "gap", ar: "ثغرة", dot: "bg-amber-500" },
  planned: { en: "planned", ar: "مخطط", dot: "bg-zinc-400" },
}

/** A small status dot with its word as the label; the card list shows the word beside it, the flow only the dot. */
export function StatusDot({ status, lang, word }: { status: Status; lang: Locale; word?: boolean }) {
  const s = WORDS[status]
  const label = lang === "ar" ? s.ar : s.en
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" title={label}>
      <span role="img" aria-label={label} className={cn("size-2 shrink-0 rounded-full", s.dot)} />
      {word && label}
    </span>
  )
}

/** Room for the text inside each shape. It belongs to the outline (below), which is drawn from the measured box. */
const ROOM = { pill: { paddingBlock: 14, paddingInline: 24 }, box: { paddingBlock: 16, paddingInline: 20 }, diamond: { paddingBlock: 0, paddingInline: 62 } }
const shapeOf = (kind: FlowStep["kind"]): keyof typeof ROOM => (kind === "ask" ? "diamond" : kind === "step" ? "box" : "pill")

/** What a card has to say when it is clicked: whether it opens a dialog, and how the outline answers the pointer and the keys. */
interface Open {
  /** The card's id, when its flowchart has details for it. */
  on?: (id: string) => void
  has: (step: FlowStep) => boolean
  hot: (id: string, how: "hover" | "focus" | null) => void
}

function Box({ node, lang, open }: { node: Node; lang: Locale; open: Open }) {
  const t = tr(lang === "ar")
  const { step } = node
  const text = t(step.text)
  const dot = step.kind === "end" ? "bg-green-600" : step.kind === "fail" ? "bg-red-600" : ""
  const state = step.status && step.status !== "works" ? step.status : null
  const opens = open.has(step)
  const shape = shapeOf(step.kind)
  return (
    <div className="flex w-72 shrink-0 justify-center">
      <div
        data-node={node.id}
        data-shape={shapeOf(step.kind)}
        title={step.code}
        className={cn("relative flex shrink-0 items-center gap-3 leading-snug", step.kind === "ask" ? "w-72 justify-center text-center text-[13px] font-semibold" : "w-60 text-sm")}
        // A diamond holds its text in the middle: about 22 letters a line, and each line needs some 40px of height.
        style={{ ...ROOM[shapeOf(step.kind)], ...(step.note && { width: 264, paddingBlock: 12 }), minHeight: step.kind === "ask" ? Math.max(112, Math.ceil(text.length / 22) * 40) : 64 }}
      >
        {/* The whole card is one button over it; the model's own button sits above (z 1), so a click on that never opens the dialog. */}
        {opens && (
          <button
            type="button"
            aria-label={text}
            aria-haspopup="dialog"
            onClick={() => open.on!(node.id)}
            onPointerEnter={() => open.hot(node.id, "hover")}
            onPointerLeave={() => open.hot(node.id, null)}
            onFocus={(e) => e.currentTarget.matches(":focus-visible") && open.hot(node.id, "focus")}
            onBlur={() => open.hot(node.id, null)}
            className={cn("absolute inset-0 cursor-pointer outline-none", shape !== "diamond" && "focus-visible:ring-2 focus-visible:ring-foreground/70")}
            style={{ borderRadius: shape === "pill" ? 40 : shape === "box" ? 12 : 0, background: "none", border: 0, padding: 0 }}
          />
        )}
        {dot && <span aria-hidden className={cn("size-2 shrink-0 rounded-full", dot)} />}
        <span className="flex min-w-0 grow flex-col gap-1">
          <span className={cn((step.note || step.model) && step.kind !== "ask" && "font-medium")}>{text}</span>
          {step.note && <span className="text-xs leading-snug text-muted-foreground">{t(step.note)}</span>}
          {step.model && <span className="pt-0.5" style={{ position: "relative", zIndex: 1 }}><ModelLine id={step.model} lang={lang} /></span>}
        </span>
        {state && <StatusDot status={state} lang={lang} />}
      </div>
    </div>
  )
}

/** The columns of a layout in a row, each from the top down. The gap leaves the lane where the line goes back up. */
function Legs({ of, lang, open }: { of: Layout; lang: Locale; open: Open }) {
  const t = tr(lang === "ar")
  return (
    <div className="flex items-start gap-10">
      {of.legs.map((leg, i) => (
        <div key={i} className="relative flex shrink-0 flex-col" style={{ gap: of.heads ? 25 : 40 }}>
          {of.heads?.[i] && (
            <h3 className="absolute start-3 font-docs-head text-base font-semibold whitespace-nowrap" style={{ top: -HEAD }}>
              {t(of.heads[i])}
            </h3>
          )}
          {leg.map((r) => (
            <div key={r.node.id} className="flex items-center">
              <Box node={r.node} lang={lang} open={open} />
              {r.sides.length > 0 && (
                <div className="flex flex-col gap-5" style={{ marginInlineStart: 56 }}>
                  {r.sides.map((s) => (
                    <Legs key={s.entry} of={s} lang={lang} open={open} />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

interface Line {
  d: string
  head?: string
  /** `x` is the label's start edge; it grows along the reading direction. `y` is its foot. */
  label?: { text: Text; x: number; y: number; w: number; centre?: boolean }
}

/** How far the lanes under and over the cards run from them, and where a joining line meets the path before a card. */
const LANE = 20
const MEET = 14
/** From the top of a column to the top of its part's name, over the line that comes in. */
const HEAD = 56
/** From the middle of a column to the lane before it: half a column (w-72) and half the gap. */
const UP = 144 + 20

/** The outline around a measured box. */
function outline(shape: string, l: number, t: number, w: number, h: number): string {
  const [r, b, x, y] = [l + w, t + h, l + w / 2, t + h / 2]
  if (shape === "diamond") return `M${x} ${t}L${r} ${y}L${x} ${b}L${l} ${y}z`
  const q = shape === "pill" ? Math.min(h / 2, 40) : 12
  return `M${l + q} ${t}H${r - q}A${q} ${q} 0 0 1 ${r} ${t + q}V${b - q}A${q} ${q} 0 0 1 ${r - q} ${b}H${l + q}A${q} ${q} 0 0 1 ${l} ${b - q}V${t + q}A${q} ${q} 0 0 1 ${l + q} ${t}z`
}

/** The shapes and the lines between them, from where the boxes really are. */
function measure(box: HTMLElement, edges: Edge[]): { shapes: { id: string; d: string }[]; lines: Line[] } {
  const o = box.getBoundingClientRect()
  const s = getComputedStyle(box).direction === "rtl" ? -1 : 1
  const shapes: { id: string; d: string }[] = []
  const at = new Map(
    Array.from(box.querySelectorAll<HTMLElement>("[data-node]")).map((el) => {
      const q = el.getBoundingClientRect()
      const [l, t] = [q.left - o.left, q.top - o.top]
      shapes.push({ id: el.dataset.node!, d: outline(el.dataset.shape!, l, t, q.width, q.height) })
      return [el.dataset.node!, { start: s > 0 ? l : l + q.width, end: s > 0 ? l + q.width : l, x: l + q.width / 2, top: t, bottom: t + q.height, y: t + q.height / 2 }]
    }),
  )
  const all = [...at.values()]
  const floor = Math.max(...all.map((c) => c.bottom)) + LANE
  const roof = Math.min(...all.map((c) => c.top)) - LANE
  const turns = new Set(edges.filter((e) => e.kind === "turn").map((e) => e.to))
  /** Into the top of a card. */
  const into = (x: number, y: number) => `M${x - 4} ${y - 6}L${x} ${y}L${x + 4} ${y - 6}z`

  const lines = edges.flatMap((e): Line[] => {
    const a = at.get(e.from)
    const b = at.get(e.to)
    if (!a || !b) return []
    const beside = (y: number) => e.label && { text: e.label, x: a.x + 8 * s, y, w: 88 }
    if (e.kind === "path") return [{ d: `M${a.x} ${a.bottom}V${b.top - 5}`, head: into(a.x, b.top), label: beside((a.bottom + b.top) / 2 + 8) }]
    if (e.kind === "turn") {
      // Out of the foot of a column, along the floor, back up the lane before the next one, and into its top.
      const lane = b.x - UP * s
      return [{ d: `M${a.x} ${a.bottom}V${floor}H${lane}V${roof}H${b.x}V${b.top - 5}`, head: into(b.x, b.top), label: beside(floor - 4) }]
    }
    if (e.kind === "side") {
      const lane = a.end + 16 * s
      const level = Math.abs(a.y - b.y) < 24
      const y1 = level ? b.y : a.y
      return [{ d: `M${a.end} ${y1}H${lane}V${b.y}H${b.start - 5 * s}`, head: `M${b.start - 6 * s} ${b.y - 4}L${b.start} ${b.y}L${b.start - 6 * s} ${b.y + 4}z`, label: e.label && { text: e.label, x: lane, y: b.y - 4, w: Math.abs(b.start - 8 * s - lane), centre: true } }]
    }
    // A joining line leaves its card at the end side and meets the path's own line just before the next card.
    const out = a.end + 16 * s
    if (turns.has(e.to)) return [{ d: `M${a.end} ${a.y}H${out}V${floor}` }]
    return [{ d: `M${a.end} ${a.y}H${out}V${b.top - MEET}H${b.x}` }]
  })
  return { shapes, lines }
}

/** Every card of a layout by its id, the answers beside a question included. */
function cardsOf(of: Layout, into = new Map<string, FlowStep>()): Map<string, FlowStep> {
  for (const leg of of.legs) for (const r of leg) {
    into.set(r.node.id, r.node.step)
    for (const s of r.sides) cardsOf(s, into)
  }
  return into
}

/** What a card may add to its dialog: the message as it stands there, and the line that starts a chat about it. */
export interface StepSlots {
  message?: ReactNode
  discuss?: ReactNode
}

/**
 * `details` (by each card's English text) makes the cards of the chart clickable: a card with an entry opens its dialog (step-dialog.tsx),
 * by click and by Enter or Space. A flowchart without `details` stays plain. `slots` adds the optional message and discuss parts.
 */
export function Flow({ flow, phases, details, slots, lang }: { flow?: FlowStep[]; phases?: Phase[]; details?: Record<string, StepDetail>; slots?: (step: FlowStep, part: Text, detail: StepDetail) => StepSlots; lang: Locale }) {
  const t = tr(lang === "ar")
  const of = useMemo(() => (phases ? layoutPhases(phases) : layout(flow!)), [flow, phases])
  const cards = useMemo(() => cardsOf(of), [of])
  const box = useRef<HTMLDivElement>(null)
  const [{ shapes, lines }, setDrawn] = useState<{ shapes: { id: string; d: string }[]; lines: Line[] }>({ shapes: [], lines: [] })
  // The card under the pointer or the keyboard's place: its outline gets stronger, nothing else changes.
  const [hot, setHot] = useState<{ id: string; how: "hover" | "focus" } | null>(null)
  // The card whose dialog is up; it stays until the dialog has closed, so the exit is seen.
  const [shown, setShown] = useState<string | null>(null)
  const [up, setUp] = useState(false)
  const open: Open = useMemo(
    () => ({
      on: details ? (id) => (setShown(id), setUp(true)) : undefined,
      has: (step) => !!details?.[step.text.en],
      hot: (id, how) => setHot((h) => (how ? { id, how } : h?.id === id ? null : h)),
    }),
    [details],
  )
  const step = shown ? cards.get(shown) : undefined
  const detail = step && details?.[step.text.en]
  // The part a card is in is the number before the colon in its id (`n6:3.1.0`): the 7th phase.
  const part = shown && phases ? phases[Number(shown.match(/^n(\d+):/)?.[1] ?? 0)]?.head : undefined
  const extra = step && detail ? slots?.(step, part ?? { en: "", ar: "" }, detail) : undefined
  useLayoutEffect(() => {
    const el = box.current!
    const read = () => setDrawn(measure(el, of.edges))
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    el.querySelectorAll("[data-node]").forEach((n) => ro.observe(n))
    return () => ro.disconnect()
  }, [of, lang])
  return (
    // The line that goes back up needs room under the cards and over them.
    <div ref={box} className={cn("relative flex w-max pt-1", of.legs.length > 1 && "pb-8 pt-8")} style={of.heads && { paddingTop: HEAD }}>
      <svg aria-hidden className="pointer-events-none absolute inset-0 size-full overflow-visible text-muted-foreground/60">
        {shapes.map((sh) => (
          <path
            key={sh.id}
            d={sh.d}
            fill="none"
            stroke="currentColor"
            strokeLinejoin="round"
            // Plain cards stay as they are. Under the pointer the outline gets a little stronger; with the keyboard it is the foreground's own colour and thicker.
            style={hot?.id === sh.id ? (hot.how === "focus" ? { color: "var(--foreground)", strokeWidth: 2.5 } : { color: "color-mix(in oklab, var(--foreground) 55%, transparent)", strokeWidth: 1.5 }) : undefined}
          />
        ))}
        {lines.map((l, i) => (
          <g key={i}>
            <path d={l.d} fill="none" stroke="currentColor" />
            {l.head && <path d={l.head} fill="currentColor" />}
          </g>
        ))}
      </svg>
      {lines.map(
        (l, i) =>
          l.label && (
            <span
              key={i}
              className={cn("absolute -translate-y-full text-xs leading-tight text-muted-foreground", l.label.centre ? "text-center" : "text-start")}
              style={{ left: lang === "ar" ? l.label.x - l.label.w : l.label.x, top: l.label.y, width: l.label.w }}
            >
              {t(l.label.text)}
            </span>
          ),
      )}
      <Legs of={of} lang={lang} open={open} />
      {step && detail && shown && (
        <StepDialog open={up} onOpenChange={setUp} lang={lang} step={step} part={part ?? { en: "", ar: "" }} detail={detail} {...extra} />
      )}
    </div>
  )
}
