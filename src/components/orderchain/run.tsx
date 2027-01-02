"use client"

// orderchain — one run: where it stands, what was wrong with the last draft, the draft, and the person's yes or no.
import { useState } from "react"

import { cn } from "@/lib/utils"

import { Textarea } from "@/components/ui/textarea"

import { Fold } from "../gear/fold"
import { Dot, Muted, Pill, type T } from "../support/parts"
import { Blocks } from "./blocks"
import { copy } from "./config"
import { changesOf, clock, type Fault, type Field, modelName, type Run } from "./pure"
import type { Now } from "./types"

export type Answer = (yes: boolean, reasons?: string[], pages?: number[]) => void
export type Mend = (fields: Record<string, string>) => void

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cn("rounded-full px-3 py-1 text-sm transition-colors duration-150", on ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground")}>
      {children}
    </button>
  )
}

const flip = <V,>(list: V[], v: V): V[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

function Faults({ faults, t }: { faults: Fault[]; t: T }) {
  return (
    <ul className="flex flex-col gap-1">
      {faults.map((f, i) => (
        <li key={i} className="text-sm">
          {t(f)}
          {f.quote ? (
            <span dir="auto" className="text-muted-foreground">
              {" "}
              «{f.quote}»
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  )
}

/** The draft's own words, open to change. What the person wrote stays on screen when a check refuses it. */
function Editor({ fields, t, busy, onMend, onClose }: { fields: Field[]; t: T; busy: boolean; onMend: Mend; onClose: () => void }) {
  const [now, setNow] = useState<Record<string, string>>({})
  const { changed, empty } = changesOf(fields, now)
  return (
    <div className="border-foreground/10 flex flex-col gap-3 border-t pt-3">
      {fields.map((f) => (
        <label key={f.id} className="flex flex-col gap-1">
          <span className="text-muted-foreground text-xs">{t(f.label)}</span>
          <Textarea dir={f.lang === "ar" ? "rtl" : "ltr"} lang={f.lang} value={now[f.id] ?? f.text} disabled={busy} maxLength={4000} onChange={(e) => setNow({ ...now, [f.id]: e.target.value })} className="field-sizing-content min-h-10 resize-none text-sm leading-relaxed" />
        </label>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <Pill variant="default" disabled={busy || empty || !Object.keys(changed).length} onClick={() => onMend(changed)}>
          {t(copy.sendEdit)}
        </Pill>
        <Pill variant="ghost" disabled={busy} onClick={onClose}>
          {t(copy.cancel)}
        </Pill>
        <Muted className="text-xs">{t(copy.editNote)}</Muted>
      </div>
    </div>
  )
}

/** The question for a person: yes, or back with a reason (and, for a pack of pictures, the pages it is about). */
function Decide({ run, isAr, t, busy, onAnswer, onMend }: { run: Run; isAr: boolean; t: T; busy: boolean; onAnswer: Answer; onMend: Mend }) {
  const [editing, setEditing] = useState(false)
  const [asking, setAsking] = useState(false)
  const [reasons, setReasons] = useState<string[]>([])
  const [pages, setPages] = useState<number[]>([])
  const p = run.person
  if (!p) return null
  if (editing) return <Editor fields={p.fields} t={t} busy={busy} onMend={onMend} onClose={() => setEditing(false)} />
  const num = new Intl.NumberFormat(isAr ? "ar-EG" : "en")
  return (
    <div className="border-foreground/10 flex flex-col gap-3 border-t pt-3">
      <p className="text-sm">{t(p.ask)}</p>
      {asking ? (
        <>
          <div role="group" aria-label={t(copy.why)} className="flex flex-wrap items-center gap-1.5">
            <span className="text-muted-foreground pe-1 text-xs">{t(copy.why)}</span>
            {p.reasons.map((r) => (
              <Chip key={r.id} on={reasons.includes(r.id)} onClick={() => setReasons(flip(reasons, r.id))}>
                {t(r.title)}
              </Chip>
            ))}
          </div>
          {p.pages > 1 ? (
            <div role="group" aria-label={t(copy.whichPages)} className="flex flex-wrap items-center gap-1.5">
              <span className="text-muted-foreground pe-1 text-xs">{t(copy.whichPages)}</span>
              {Array.from({ length: p.pages }, (_, i) => i + 1).map((n) => (
                <Chip key={n} on={pages.includes(n)} onClick={() => setPages(flip(pages, n))}>
                  {num.format(n)}
                </Chip>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {asking ? (
          <Pill variant="default" disabled={busy || !reasons.length} onClick={() => onAnswer(false, reasons, [...pages].sort((a, b) => a - b))}>
            {t(copy.send)}
          </Pill>
        ) : (
          <Pill variant="default" disabled={busy} onClick={() => onAnswer(true)}>
            {t(copy.yes)}
          </Pill>
        )}
        <Pill variant={asking ? "ghost" : "outline"} disabled={busy} onClick={() => setAsking(!asking)}>
          {t(asking ? copy.cancel : copy.back)}
        </Pill>
        {p.fields.length && !asking ? (
          <Pill variant="outline" disabled={busy} onClick={() => setEditing(true)}>
            {t(copy.edit)}
          </Pill>
        ) : null}
        <Muted className="text-xs">{t(copy.draftOnly)}</Muted>
      </div>
    </div>
  )
}

/** Where the run stands, in one line. */
function Status({ run, now, isAr, t }: { run: Run; now: Now | null; isAr: boolean; t: T }) {
  const num = new Intl.NumberFormat(isAr ? "ar-EG" : "en")
  const at = run.at ? t(run.at.title) : ""
  if (now) {
    const doing = now.doing === "pictures" ? copy.pictures : now.doing === "render" ? copy.render : copy.writing
    return (
      <p role="status" className="flex flex-wrap items-center gap-2 text-sm">
        <Dot tone="run" />
        {at} · {t(doing)}
        {now.doing === "pictures" && now.total ? ` ${num.format(now.done)} ${t(copy.of)} ${num.format(now.total)}` : ""}
        {now.doing === "model" && run.at?.model ? <span className="text-muted-foreground" dir="ltr">{modelName(run.at.model)}</span> : null}
      </p>
    )
  }
  const [tone, words] = run.state === "done" ? (["ok", copy.accepted] as const) : run.state === "person" ? (["run", copy.waiting] as const) : run.state === "stopped" ? (["fail", copy.stopped] as const) : (["none", copy.paused] as const)
  return (
    <p role="status" className="flex items-center gap-2 text-sm">
      <Dot tone={tone} />
      {t(words)}
      {run.state === "open" && at ? <span className="text-muted-foreground">· {at}</span> : null}
    </p>
  )
}

export function RunView({ run, now, isAr, t, busy, onAnswer, onMend, onAgain, onError }: { run: Run; now: Now | null; isAr: boolean; t: T; busy: boolean; onAnswer: Answer; onMend: Mend; onAgain: () => void; onError: (e: string) => void }) {
  const given = run.given
  return (
    <div className="flex flex-col gap-4">
      <Status run={run} now={now} isAr={isAr} t={t} />
      {run.faults.length ? <Faults faults={run.faults} t={t} /> : null}
      {run.state === "stopped" && !now ? (
        <span>
          <Pill disabled={busy} onClick={onAgain}>
            {t(copy.twoMore)}
          </Pill>
        </span>
      ) : null}
      <Blocks blocks={run.blocks} t={t} onError={onError} />
      {/* A new round of the same run asks afresh. */}
      <Decide key={`${run.id}:${run.tries.length}:${run.at?.id}`} run={run} isAr={isAr} t={t} busy={busy} onAnswer={onAnswer} onMend={onMend} />
      <div className="flex flex-col">
        {given.asked || given.series || given.notes.length || given.lessons ? (
          <Fold label={t(copy.given)}>
            {[[copy.asked, given.asked], [copy.series, given.series ? t(given.series) : null], [copy.lessons, given.lessons ? new Intl.NumberFormat(isAr ? "ar-EG" : "en").format(given.lessons) : null]].map(([label, words]) =>
              words ? (
                <p key={(label as typeof copy.asked).en} className="text-muted-foreground py-1 text-xs leading-relaxed whitespace-pre-line">
                  <span className="text-foreground">{t(label as typeof copy.asked)}</span> <span dir="auto">{words as string}</span>
                </p>
              ) : null,
            )}
            {given.notes.map((n, i) => (
              <p key={i} className="text-muted-foreground py-1 text-xs leading-relaxed">
                <span className="text-foreground" dir="auto">{t(n.title)}</span> {t(n.use)}
              </p>
            ))}
          </Fold>
        ) : null}
        {run.notes.length ? (
          <Fold label={t(copy.notes)}>
            {run.notes.map((n, i) => (
              <p key={i} className="text-muted-foreground py-1 text-xs leading-relaxed">
                <span className="text-foreground">{t(n.title)}</span> {t(n.note)}
              </p>
            ))}
          </Fold>
        ) : null}
        {run.tries.length ? (
          <Fold label={t(copy.tries)}>
            <ol className="flex flex-col gap-2">
              {run.tries.map((x, i) => (
                <li key={i} className="flex flex-col gap-0.5">
                  <p className="flex flex-wrap items-center gap-2 text-xs">
                    <Dot tone={x.ok ? "ok" : x.broke ? "none" : "fail"} />
                    {t(run.steps.find((s) => s.id === x.step)?.title ?? { en: x.step, ar: x.step })}
                    <span className="text-muted-foreground tabular-nums">{clock(x.at)}</span>
                    {x.model ? <span className="text-muted-foreground" dir="ltr">{modelName(x.model)}</span> : null}
                    {x.ok ? <span className="text-muted-foreground">{t(copy.good)}</span> : null}
                  </p>
                  {x.broke ? <p dir="auto" className="text-muted-foreground text-xs">{x.broke}</p> : null}
                  {x.faults.length ? <Faults faults={x.faults} t={t} /> : null}
                </li>
              ))}
            </ol>
          </Fold>
        ) : null}
      </div>
    </div>
  )
}
