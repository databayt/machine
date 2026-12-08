"use client"

// docs/flow — a flowchart for the guide: compact outlined cards in columns (flow-pure.ts says which card goes where) and thin grey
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

function Box({ node, lang }: { node: Node; lang: Locale }) {
  const t = tr(lang === "ar")
  const { step } = node
  const dot = step.kind === "end" ? "bg-green-600" : step.kind === "fail" ? "bg-red-600" : ""
  const state = step.status && step.status !== "works" ? step.status : null
  return (
    <div data-node={node.id} title={step.code} className={cn("flex min-h-20 w-56 shrink-0 items-center gap-3 rounded-2xl border border-foreground/15 px-5 py-4 text-sm leading-snug", step.kind === "ask" && "font-semibold")}>
      {dot && <span aria-hidden className={cn("size-2 shrink-0 rounded-full", dot)} />}
      <span className="min-w-0 grow">{t(step.text)}</span>
      {state && <StatusDot status={state} lang={lang} />}
    </div>
  )
}

/** The columns of a layout in a row. A column that reads up stands on the floor. */
function Columns({ of, lang }: { of: Layout; lang: Locale }) {
  return (
    <div className="flex items-stretch">
      {of.columns.map((c, i) =>
        c.kind === "stack" ? (
          <div key={i} className={cn("flex shrink-0 gap-10", c.up ? "flex-col-reverse" : "flex-col", i > 0 && "ms-14")}>
            {c.nodes.map((n) => (
              <Box key={n.id} node={n} lang={lang} />
            ))}
          </div>
        ) : (
          <div key={i} className="ms-28 flex shrink-0 flex-col gap-10">
            {c.rows.map((r, k) => (
              <Columns key={k} of={r} lang={lang} />
            ))}
          </div>
        ),
      )}
    </div>
  )
}

interface Line {
  d: string
  head: string
  label?: { text: Text; x: number; y: number; w: number }
}

/** The lines, from where the cards really are. A crossing line turns once, in the empty lane between two columns. */
function measure(box: HTMLElement, edges: Edge[]): Line[] {
  const o = box.getBoundingClientRect()
  const rtl = getComputedStyle(box).direction === "rtl"
  const at = new Map(Array.from(box.querySelectorAll<HTMLElement>("[data-node]")).map((el) => [el.dataset.node!, el.getBoundingClientRect()]))
  return edges.flatMap((e): Line[] => {
    const a = at.get(e.from)
    const b = at.get(e.to)
    if (!a || !b) return []
    if (e.down) {
      const x = a.left - o.left + a.width / 2
      const s = b.top > a.top ? 1 : -1
      const [y1, y2] = s > 0 ? [a.bottom - o.top, b.top - o.top] : [a.top - o.top, b.bottom - o.top]
      return [{ d: `M${x} ${y1}V${y2 - 5 * s}`, head: `M${x - 4} ${y2 - 6 * s}L${x} ${y2}L${x + 4} ${y2 - 6 * s}z` }]
    }
    const s = rtl ? -1 : 1
    const x1 = (rtl ? a.left : a.right) - o.left
    const x2 = (rtl ? b.right : b.left) - o.left
    const y2 = b.top - o.top + b.height / 2
    // Nearly level is level: a small step in a line reads as a mistake.
    const mid = a.top - o.top + a.height / 2
    const y1 = Math.abs(mid - y2) < a.height / 2 - 12 ? y2 : mid
    // An answer's line turns right after its question and leaves room for the label; a line that goes on turns just before its card.
    const lane = e.label ? x1 + 20 * s : x2 - 28 * s
    const head = `M${x2 - 6 * s} ${y2 - 4}L${x2} ${y2}L${x2 - 6 * s} ${y2 + 4}z`
    return [{ d: `M${x1} ${y1}H${lane}V${y2}H${x2 - 5 * s}`, head, label: e.label && { text: e.label, x: Math.min(lane, x2 - 8 * s), y: y2, w: Math.abs(x2 - 8 * s - lane) } }]
  })
}

export function Flow({ flow, lang }: { flow: FlowStep[]; lang: Locale }) {
  const t = tr(lang === "ar")
  const of = useMemo(() => layout(flow), [flow])
  const box = useRef<HTMLDivElement>(null)
  const [lines, setLines] = useState<Line[]>([])
  useLayoutEffect(() => {
    const el = box.current!
    const read = () => setLines(measure(el, of.edges))
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    el.querySelectorAll("[data-node]").forEach((n) => ro.observe(n))
    return () => ro.disconnect()
  }, [of, lang])
  return (
    <div ref={box} className="relative flex w-max pt-1">
      <svg aria-hidden className="pointer-events-none absolute inset-0 size-full overflow-visible text-muted-foreground/60">
        {lines.map((l, i) => (
          <g key={i}>
            <path d={l.d} fill="none" stroke="currentColor" />
            <path d={l.head} fill="currentColor" />
          </g>
        ))}
      </svg>
      {lines.map(
        (l, i) =>
          l.label && (
            <span key={i} className="absolute -translate-y-full px-1 pb-1 text-center text-xs leading-tight text-muted-foreground" style={{ left: l.label.x, top: l.label.y, width: l.label.w }}>
              {t(l.label.text)}
            </span>
          ),
      )}
      <Columns of={of} lang={lang} />
    </div>
  )
}
