"use client"

// docs/flow — a flowchart for the guide, drawn in HTML so it follows the reading direction by itself. A sequence is a row of outlined
// cards joined by one thin grey line with a small arrowhead; a question (`ask`, semibold) opens one row per answer, stacked after
// it, each with a small label on its line; answers that go on meet again in a bar before the next card. The code that does a step
// is its `title`; a dot shows only for a gap or a plan, and a green or red dot marks an end or a failure.
import { useLayoutEffect, useRef, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { cn } from "@/lib/utils"

import type { FlowStep, Status } from "./config"

const WORDS: Record<Status, { en: string; ar: string; dot: string }> = {
  works: { en: "works", ar: "يعمل", dot: "bg-green-600" },
  gap: { en: "gap", ar: "ثغرة", dot: "bg-amber-500" },
  planned: { en: "planned", ar: "مخطط", dot: "bg-zinc-400" },
}

const LINE = "bg-muted-foreground/50"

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

/** A line along the row with its head at the end side (the row mirrors in RTL by itself). */
function Arrow({ label }: { label?: string }) {
  return (
    <div className={cn("grid shrink-0 grid-rows-[1fr_auto_1fr] items-center self-stretch", label ? "w-24" : "w-8")} aria-hidden={!label}>
      <span className="self-end px-1 pb-0.5 text-center text-xs leading-tight text-muted-foreground">{label}</span>
      <div className="flex items-center">
        <div className={cn("h-px grow", LINE)} />
        <div className="size-0 border-y-[4px] border-s-[5px] border-y-transparent border-s-muted-foreground/60" />
      </div>
      <span />
    </div>
  )
}

function Box({ step, lang }: { step: FlowStep; lang: Locale }) {
  const t = tr(lang === "ar")
  const dot = step.kind === "end" ? "bg-green-600" : step.kind === "fail" ? "bg-red-600" : ""
  const state = step.status && step.status !== "works" ? step.status : null
  return (
    <div title={step.code} className={cn("flex w-44 shrink-0 items-start gap-2 rounded-2xl border border-foreground/15 px-3 py-2 text-sm leading-snug", step.kind === "ask" && "font-semibold")}>
      {dot && <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", dot)} />}
      <span className="min-w-0 grow">{t(step.text)}</span>
      {state && <StatusDot status={state} lang={lang} />}
    </div>
  )
}

const terminal = (s: FlowStep) => s.kind === "end" || s.kind === "fail"

/** Whether a sequence goes on to what follows it: it does not end, or one answer of its last question does not. */
export const open = (steps: FlowStep[]): boolean => {
  const last = steps.at(-1)
  return !!last && (last.branches?.length ? last.branches.some((b) => open(b.steps)) : !terminal(last))
}

/** The centre of each direct row of a stack, in the stack's own pixels, kept current. */
function useCentres(ref: React.RefObject<HTMLDivElement | null>): number[] {
  const [c, setC] = useState<number[]>([])
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const read = () => {
      const next = Array.from(el.children).map((r) => (r as HTMLElement).offsetTop + (r as HTMLElement).offsetHeight / 2)
      setC((old) => (old.length === next.length && old.every((v, i) => Math.abs(v - next[i]) < 0.5) ? old : next))
    }
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    Array.from(el.children).forEach((r) => ro.observe(r))
    return () => ro.disconnect()
  }, [ref])
  return c
}

/** A vertical bar from the first to the last of `at` (and the stack's middle, where the line to the next card attaches). */
function Bar({ at, show }: { at: number[]; show: boolean }) {
  if (!show || at.length === 0) return <div className="w-px self-stretch" aria-hidden />
  const first = Math.min(...at)
  const last = Math.max(...at)
  return (
    <div className="relative w-px self-stretch" aria-hidden>
      <div className={cn("absolute inset-x-0", LINE)} style={{ top: `min(${first}px, 50%)`, bottom: `min(calc(100% - ${last}px), 50%)` }} />
    </div>
  )
}

/** The answers of a question: stacked rows between a fork bar and (when something follows) a join bar. */
function Fork({ step, lang, joined }: { step: FlowStep; lang: Locale; joined: boolean }) {
  const t = tr(lang === "ar")
  const stack = useRef<HTMLDivElement>(null)
  const centres = useCentres(stack)
  const branches = step.branches!
  const going = branches.map((b) => open(b.steps))
  const joins = joined && going.some(Boolean)
  return (
    <div className="flex items-center">
      <div className={cn("h-px w-4 shrink-0", LINE)} aria-hidden />
      <Bar at={centres} show={branches.length > 1} />
      <div ref={stack} className="relative flex flex-col gap-3">
        {branches.map((b, k) => (
          <div key={k} className="flex min-h-14 items-center">
            <div className={cn("h-px w-4 shrink-0", LINE)} aria-hidden />
            <Arrow label={t(b.label)} />
            <Sequence steps={b.steps} lang={lang} joined={joins} />
            {joins && going[k] && <div className={cn("h-px min-w-4 grow", LINE)} aria-hidden />}
          </div>
        ))}
      </div>
      <Bar at={centres.filter((_, k) => going[k])} show={joins} />
    </div>
  )
}

/** `joined`: something follows this sequence, so the open answers of its last question meet again. */
function Sequence({ steps, lang, joined = false }: { steps: FlowStep[]; lang: Locale; joined?: boolean }) {
  return (
    <div className="flex items-center">
      {steps.map((step, i) => (
        <div key={i} className="flex items-center">
          {i > 0 && <Arrow />}
          <Box step={step} lang={lang} />
          {!!step.branches?.length && <Fork step={step} lang={lang} joined={joined || i < steps.length - 1} />}
        </div>
      ))}
    </div>
  )
}

export function Flow({ flow, lang }: { flow: FlowStep[]; lang: Locale }) {
  return (
    <div className="w-max">
      <Sequence steps={flow} lang={lang} />
    </div>
  )
}
