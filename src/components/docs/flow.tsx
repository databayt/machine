"use client"

// docs/flow — a flowchart for the guide: the standard flowchart shapes along a U (flow-pure.ts says which card goes where) and thin grey
// lines drawn from the cards' measured places, so it follows the reading direction by itself. A question is semibold; the code that
// does a step is its `title`; a dot marks a gap or a plan, an end or a failure.
import { useLayoutEffect, useMemo, useRef, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { cn } from "@/lib/utils"

import type { FlowStep, Status, Text } from "./config"
import { layout, type Edge, type Layout, type Node } from "./flow-pure"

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

/** Room for the text inside each shape, in px: above and below, start and end. It belongs to the outline (below), which is drawn from the measured box. */
const ROOM: Record<FlowStep["kind"], { paddingBlock: string; paddingInline: string }> = {
  start: { paddingBlock: "14px", paddingInline: "28px" },
  end: { paddingBlock: "14px", paddingInline: "24px" },
  fail: { paddingBlock: "14px", paddingInline: "24px" },
  step: { paddingBlock: "16px", paddingInline: "20px" },
  ask: { paddingBlock: "0", paddingInline: "62px" },
  input: { paddingBlock: "26px 16px", paddingInline: "20px" },
  data: { paddingBlock: "16px", paddingInline: "30px" },
  document: { paddingBlock: "16px 30px", paddingInline: "20px" },
  store: { paddingBlock: "28px 20px", paddingInline: "20px" },
  sub: { paddingBlock: "16px", paddingInline: "26px" },
  wait: { paddingBlock: "16px", paddingInline: "20px 44px" },
}

function Box({ node, lang }: { node: Node; lang: Locale }) {
  const t = tr(lang === "ar")
  const { step } = node
  const text = t(step.text)
  const dot = step.kind === "end" ? "bg-green-600" : step.kind === "fail" ? "bg-red-600" : ""
  const state = step.status && step.status !== "works" ? step.status : null
  return (
    <div className="flex w-72 shrink-0 justify-center">
      <div
        data-node={node.id}
        data-kind={step.kind}
        title={step.code}
        className={cn("flex shrink-0 items-center gap-3 leading-snug", step.kind === "ask" ? "w-72 justify-center text-center text-[13px] font-semibold" : "w-60 text-sm")}
        // A diamond holds its text in the middle: about 22 letters a line, and each line needs some 40px of height.
        style={{ ...ROOM[step.kind], minHeight: step.kind === "ask" ? Math.max(112, Math.ceil(text.length / 22) * 40) : 64 }}
      >
        {dot && <span aria-hidden className={cn("size-2 shrink-0 rounded-full", dot)} />}
        <span className="min-w-0 grow">{text}</span>
        {state && <StatusDot status={state} lang={lang} />}
      </div>
    </div>
  )
}

/** The legs of a layout in a row. They share the height, so both ends of the U line up; every second one reads from the floor up. */
function Legs({ of, lang }: { of: Layout; lang: Locale }) {
  return (
    <div className="flex items-stretch gap-10">
      {of.legs.map((leg, i) => (
        <div key={i} className={cn("flex shrink-0 justify-between gap-10", i % 2 ? "flex-col-reverse" : "flex-col")}>
          {leg.map((r) => (
            <div key={r.node.id} className="flex items-center">
              <Box node={r.node} lang={lang} />
              {r.sides.length > 0 && (
                <div className="flex flex-col gap-5" style={{ marginInlineStart: 56 }}>
                  {r.sides.map((s) => (
                    <Legs key={s.entry} of={s} lang={lang} />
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

/** How far the floor lane (and the one over the top) runs from the cards, and where a joining line meets the path before a card. */
const LANE = 24
const MEET = 18

/** A standard flowchart shape around a box. `s` is 1 left to right, -1 right to left. */
function outline(kind: FlowStep["kind"], l: number, t: number, w: number, h: number, s: number): string {
  const r = l + w
  const b = t + h
  const [x, y] = [l + w / 2, t + h / 2]
  const round = (q: number) => `M${l + q} ${t}H${r - q}A${q} ${q} 0 0 1 ${r} ${t + q}V${b - q}A${q} ${q} 0 0 1 ${r - q} ${b}H${l + q}A${q} ${q} 0 0 1 ${l} ${b - q}V${t + q}A${q} ${q} 0 0 1 ${l + q} ${t}z`
  switch (kind) {
    case "start":
    case "end":
    case "fail":
      return round(Math.min(h / 2, 40))
    case "ask":
      return `M${x} ${t}L${r} ${y}L${x} ${b}L${l} ${y}z`
    case "input":
      return `M${l} ${s > 0 ? t + 14 : t}L${r} ${s > 0 ? t : t + 14}V${b}H${l}z`
    case "data":
      return s > 0 ? `M${l + 18} ${t}H${r}L${r - 18} ${b}H${l}z` : `M${l} ${t}H${r - 18}L${r} ${b}H${l + 18}z`
    case "document":
      return `M${l} ${t}H${r}V${b - 8}Q${l + w * 0.75} ${b - 24} ${x} ${b - 8}T${l} ${b - 8}z`
    case "store":
      return `M${l} ${t + 8}A${w / 2} 8 0 0 1 ${r} ${t + 8}V${b - 8}A${w / 2} 8 0 0 1 ${l} ${b - 8}zM${l} ${t + 8}A${w / 2} 8 0 0 0 ${r} ${t + 8}`
    case "sub":
      return `${round(4)}M${l + 12} ${t}V${b}M${r - 12} ${t}V${b}`
    case "wait":
      return s > 0 ? `M${l} ${t}H${r - h / 2}A${h / 2} ${h / 2} 0 0 1 ${r - h / 2} ${b}H${l}z` : `M${r} ${t}H${l + h / 2}A${h / 2} ${h / 2} 0 0 0 ${l + h / 2} ${b}H${r}z`
    default:
      return round(4)
  }
}

/** The shapes and the lines between them, from where the boxes really are. */
function measure(box: HTMLElement, edges: Edge[]): { shapes: string[]; lines: Line[] } {
  const o = box.getBoundingClientRect()
  const s = getComputedStyle(box).direction === "rtl" ? -1 : 1
  const shapes: string[] = []
  const at = new Map(
    Array.from(box.querySelectorAll<HTMLElement>("[data-node]")).map((el) => {
      const q = el.getBoundingClientRect()
      const [l, t] = [q.left - o.left, q.top - o.top]
      const kind = el.dataset.kind as FlowStep["kind"]
      shapes.push(outline(kind, l, t, q.width, q.height, s))
      // Where a line touches: the middle of a side, which a slant or a wave draws a little inside the box.
      const [inX, inTop, inFoot] = [kind === "data" ? 9 : 0, kind === "input" ? 7 : 0, kind === "document" ? 8 : 0]
      return [el.dataset.node!, { start: s > 0 ? l + inX : l + q.width - inX, end: s > 0 ? l + q.width - inX : l + inX, x: l + q.width / 2, top: t + inTop, bottom: t + q.height - inFoot, y: t + q.height / 2 }]
    }),
  )
  const all = [...at.values()]
  const floor = Math.max(...all.map((c) => c.bottom)) + LANE
  const roof = Math.min(...all.map((c) => c.top)) - LANE
  const turns = new Map(edges.filter((e) => e.kind === "turn").map((e) => [e.to, e]))
  const pathInto = new Map(edges.filter((e) => e.kind === "path").map((e) => [e.to, e]))
  /** Into a card from above (dir 1) or below (dir -1). */
  const into = (x: number, y: number, dir: number) => `M${x - 4} ${y - 6 * dir}L${x} ${y}L${x + 4} ${y - 6 * dir}z`

  const lines = edges.flatMap((e): Line[] => {
    const a = at.get(e.from)
    const b = at.get(e.to)
    if (!a || !b) return []
    const side = (y: number, w = 88) => e.label && { text: e.label, x: a.x + 8 * s, y, w }
    if (e.kind === "path") {
      const dir = b.top > a.top ? 1 : -1
      const [y1, y2] = dir > 0 ? [a.bottom, b.top] : [a.top, b.bottom]
      return [{ d: `M${a.x} ${y1}V${y2 - 5 * dir}`, head: into(a.x, y2, dir), label: side((y1 + y2) / 2 + 8) }]
    }
    if (e.kind === "turn") {
      // The bottom of the U: out of the foot of one leg, along the floor, into the foot of the next (or the same over the top).
      const low = a.y > (floor + roof) / 2 || b.y > (floor + roof) / 2
      const lane = low ? floor : roof
      const [y1, y2] = low ? [a.bottom, b.bottom] : [a.top, b.top]
      return [{ d: `M${a.x} ${y1}V${lane}H${b.x}V${y2 + (low ? 5 : -5)}`, head: into(b.x, y2, low ? -1 : 1), label: side(low ? lane - 4 : lane + 18) }]
    }
    if (e.kind === "side") {
      const lane = a.end + 16 * s
      const level = Math.abs(a.y - b.y) < 24
      const y1 = level ? b.y : a.y
      return [{ d: `M${a.end} ${y1}H${lane}V${b.y}H${b.start - 5 * s}`, head: `M${b.start - 6 * s} ${b.y - 4}L${b.start} ${b.y}L${b.start - 6 * s} ${b.y + 4}z`, label: e.label && { text: e.label, x: lane, y: b.y - 4, w: Math.abs(b.start - 8 * s - lane), centre: true } }]
    }
    // A joining line leaves its card at the end side and meets the path's own line just before the next card.
    const out = a.end + 16 * s
    const turn = turns.get(e.to)
    if (turn) return [{ d: `M${a.end} ${a.y}H${out}V${b.y > (floor + roof) / 2 ? floor : roof}` }]
    const from = at.get(pathInto.get(e.to)?.from ?? "")
    const down = !from || b.top > from.top
    return [{ d: `M${a.end} ${a.y}H${out}V${down ? b.top - MEET : b.bottom + MEET}H${b.x}` }]
  })
  return { shapes, lines }
}

export function Flow({ flow, lang }: { flow: FlowStep[]; lang: Locale }) {
  const t = tr(lang === "ar")
  const of = useMemo(() => layout(flow), [flow])
  const box = useRef<HTMLDivElement>(null)
  const [{ shapes, lines }, setDrawn] = useState<{ shapes: string[]; lines: Line[] }>({ shapes: [], lines: [] })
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
    // The floor lane needs room under the cards, and a third leg needs it over them too. The U keeps some height when it has few cards.
    <div ref={box} className={cn("relative flex w-max pt-1", of.legs.length > 1 && "min-h-80 pb-8", of.legs.length > 2 && "pt-8")}>
      <svg aria-hidden className="pointer-events-none absolute inset-0 size-full overflow-visible text-muted-foreground/60">
        {shapes.map((d, i) => (
          <path key={`s${i}`} d={d} fill="none" stroke="currentColor" strokeLinejoin="round" />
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
      <Legs of={of} lang={lang} />
    </div>
  )
}
