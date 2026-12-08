"use client"

import { useEffect, useReducer, useRef } from "react"
import { ArrowRightIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon, XIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import type { Answered, AskQuestion } from "./ask-pure"
import { copy, tr } from "./config"
import { collect, initState, isAnswered, reduce, tabDelta, type WAction } from "./wizard-pure"

/**
 * The Claude app's question card (AskUserQuestion), mirrored: a soft card docked where the composer sits, a
 * `‹ 1 of 2 ›` row with a round ✕, the question large, options as a label and a grey description between hairlines,
 * a free-text row on the last question and a pill that reads Next, then Submit. Picking only marks the choice (a
 * check at the label's end); Next moves on. Keys: digits pick · Enter = Next / Submit · Esc = ✕ · ←/→ switch
 * questions (mirrored in RTL). Arabic runs the whole card right to left.
 */
export function Wizard({
  questions,
  isAr,
  onSubmit,
  onCancel,
  initial,
  submitLabel,
  onSkip,
  onBack,
}: {
  questions: readonly AskQuestion[]
  isAr: boolean
  onSubmit: (answers: Answered[]) => void
  /** ✕ or Esc: the run goes on with its defaults. */
  onCancel: () => void
  /** The chat's own questions: the choice each starts on (its default). */
  initial?: readonly (number | null)[]
  /** The chat's own questions: the last button reads this ("Run") in place of Submit. */
  submitLabel?: string
  /** Skip: the request runs as it is. Shown only when given. */
  onSkip?: () => void
  /** Back to settings (a request from the gear). Shown only when given. */
  onBack?: () => void
}) {
  const t = tr(isAr)
  const [s, dispatch] = useReducer(reduce, questions, (qs: readonly AskQuestion[]) => initState(qs, undefined, initial))
  const root = useRef<HTMLDivElement>(null)
  const outcome = useRef({ onSubmit, onCancel })
  outcome.current = { onSubmit, onCancel }

  useEffect(() => {
    root.current?.focus({ preventScroll: true })
    root.current?.scrollIntoView({ block: "nearest" })
  }, [])
  useEffect(() => {
    if (s.done === "submit") outcome.current.onSubmit(collect(s))
    else if (s.done === "cancel") outcome.current.onCancel()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it ends
  }, [s.done])

  const act = (a: WAction) => dispatch(a)
  const total = questions.length
  const q = s.questions[s.tab]!
  const first = s.tab === 0
  const last = s.tab === total - 1
  // Ready: this question has an answer (Next), or anything has one (Submit).
  const ready = last ? collect(s).length > 0 : isAnswered(s, s.tab)
  const count = t(copy.wizCount).replace("{n}", String(s.tab + 1)).replace("{total}", String(total))

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const k = e.key
    const typing = e.target instanceof HTMLInputElement
    const go = (a: WAction) => {
      e.preventDefault()
      e.stopPropagation()
      act(a)
    }
    if (k === "Enter") return go({ type: "next" })
    if (k === "Escape") return go({ type: "esc" })
    if (typing) return
    if ((k === "ArrowLeft" || k === "ArrowRight") && total > 1) return go({ type: "step", delta: tabDelta(k, isAr) })
    if (/^[1-9]$/.test(k)) return go({ type: "select", option: Number(k) - 1 })
  }

  return (
    <div
      ref={root}
      role="group"
      aria-label={t(copy.wizLabel)}
      tabIndex={0}
      dir={isAr ? "rtl" : "ltr"}
      onKeyDown={onKeyDown}
      className="mt-3 flex max-h-[calc(100dvh-7rem)] w-full flex-col rounded-3xl border border-[color:var(--ask-edge)] bg-[color:var(--ask-card)] px-6 pb-4 pt-4 font-sans text-[color:var(--ask-ink)] shadow-[0_0_0_1px_var(--ask-ring),0_12px_32px_-12px_rgba(0,0,0,0.12)] outline-none"
    >
      <div className="flex shrink-0 items-center justify-between">
        <div className="-ms-1 flex items-center text-[15px] leading-6 text-[color:var(--ask-muted)]">
          <Chevron label={t(copy.wizPrev)} off={first} onClick={() => act({ type: "step", delta: -1 })}>
            <ChevronLeftIcon className="size-5 rtl:rotate-180" strokeWidth={1.5} aria-hidden />
          </Chevron>
          <span className="px-3" dir={isAr ? "rtl" : "ltr"}>
            {count}
          </span>
          <Chevron label={t(copy.wizNext)} off={last} onClick={() => act({ type: "step", delta: 1 })}>
            <ChevronRightIcon className="size-5 rtl:rotate-180" strokeWidth={1.5} aria-hidden />
          </Chevron>
        </div>
        <button
          type="button"
          tabIndex={-1}
          aria-label={t(copy.wizDecline)}
          onClick={() => act({ type: "esc" })}
          className="-me-2 flex size-11 items-center justify-center rounded-full bg-[color:var(--ask-close)] text-[color:var(--ask-ink)]"
        >
          <XIcon className="size-[22px]" strokeWidth={1.5} aria-hidden />
        </button>
      </div>

      <div className="-mx-6 mt-[14px] min-h-0 flex-1 overflow-y-auto px-6">
        <p dir="auto" className="text-[21px] font-medium leading-7 tracking-[-0.02em] text-[color:var(--ask-ink)]">
          {q.question}
        </p>
        <div className="mt-7">
          {q.options.map((o, i) => {
            const on = q.multiSelect ? s.checked[s.tab]![i] : s.picks[s.tab] === i
            return (
              <div
                key={i}
                role={q.multiSelect ? "checkbox" : "radio"}
                aria-checked={!!on}
                tabIndex={-1}
                onClick={() => act({ type: "select", option: i })}
                className="cursor-pointer border-b pe-7 outline-none border-[color:var(--ask-divider)] py-[14px] first:pt-0 last:border-b-0"
              >
                <div className="flex items-start justify-between gap-3 text-[15.5px] font-medium leading-6 tracking-[-0.01em]">
                  <span dir="auto" className="min-w-0 break-words">
                    {o.label}
                  </span>
                  {on && <CheckIcon className="mt-1 size-4 shrink-0" strokeWidth={2} aria-hidden />}
                </div>
                {o.description && (
                  <p dir="auto" className="break-words text-[14px] leading-[21px] tracking-[-0.015em] text-[color:var(--ask-muted)]">
                    {o.description}
                  </p>
                )}
              </div>
            )
          })}
          {(last || q.options.length === 0) && (
            <div className="py-4">
              <input
                value={s.typed[s.tab]}
                onChange={(e) => act({ type: "text", text: e.target.value })}
                dir="auto"
                spellCheck={false}
                maxLength={500}
                aria-label={t(copy.wizTypeAnswer)}
                placeholder={t(copy.wizTypeAnswer)}
                className="block h-6 w-full bg-transparent text-[16px] leading-6 text-[color:var(--ask-ink)] outline-none placeholder:text-[color:var(--ask-muted)] placeholder:opacity-75"
              />
            </div>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-end gap-2 pt-4">
        {onBack && (
          <button type="button" onClick={onBack} className="me-auto h-[42px] rounded-full px-3 text-[15px] text-[color:var(--ask-muted)] hover:text-[color:var(--ask-ink)]">
            {t(copy.startBack)}
          </button>
        )}
        {onSkip && (
          <button type="button" onClick={onSkip} className="h-[42px] rounded-full px-4 text-[15px] text-[color:var(--ask-muted)] hover:text-[color:var(--ask-ink)]">
            {t(copy.startSkip)}
          </button>
        )}
        <button
          type="button"
          tabIndex={-1}
          aria-disabled={!ready}
          onClick={() => act({ type: "next" })}
          className={cn(
            "inline-flex h-[42px] min-w-[116px] items-center justify-center gap-2 rounded-full px-5 text-[16px] font-medium leading-none transition-colors",
            ready
              ? "bg-[color:var(--ask-button-ready)] text-[color:var(--ask-button-ready-fg)]"
              : "bg-[color:var(--ask-button)] text-[color:var(--ask-button-fg)]",
          )}
        >
          {last ? (submitLabel ?? t(copy.wizSubmit)) : t(copy.wizNext)}
          {!last && <ArrowRightIcon className="size-5 rtl:rotate-180" strokeWidth={1.5} aria-hidden />}
        </button>
      </div>
    </div>
  )
}

/** A chevron beside the count: dark while it has somewhere to go, dim when it does not. */
function Chevron({
  label,
  off,
  onClick,
  children,
}: {
  label: string
  off: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      aria-disabled={off}
      onClick={onClick}
      className={cn("flex size-6 items-center justify-center", off ? "text-[color:var(--ask-dim)]" : "text-[color:var(--ask-muted)]")}
    >
      {children}
    </button>
  )
}
