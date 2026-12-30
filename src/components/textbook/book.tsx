"use client"

import { useState } from "react"
import { ArrowLeft, Check } from "lucide-react"

import { cn } from "@/lib/utils"

import { Muted, Pill, type T, word } from "../support/parts"
import { copy, kinds, stages, whys } from "./config"
import type { Doing } from "./content"
import { MaterialsView } from "./materials"
import { type Book, type Line, groupWaiting } from "./pure"
import { ReviewView } from "./review"

/** What the numbers of a stage say, when it has any. */
function detail(b: Book, stage: string, t: T): string | null {
  switch (stage) {
    case "edition":
      return b.inUse === "confirmed" ? t(copy.confirmed) : b.edition
    case "transcribe":
      return b.pages ? `${b.pagesDone}/${b.pages} ${t(copy.pages)}` : null
    case "verify":
      return b.agreement ? `${t(copy.agreement)} ${(b.agreement * 100).toFixed(1)}%` : null
    case "lessons":
      return b.lessons ? `${b.lessonsCut}/${b.lessons} ${t(copy.lessons)}` : null
    case "study":
      return b.lessons ? `${b.packs}/${b.lessons} ${t(copy.packs)}` : null
    default:
      return null
  }
}

/** One book: its nine stages, what waits for a person, and what can be started from here. */
export function BookView({ book, line, isAr, t, busy, doing, onBack }: { book: Book; line: Line; isAr: boolean; t: T; busy: boolean; doing: Doing; onBack: () => void }) {
  const [started, setStarted] = useState(false)
  const waits = groupWaiting(line.waiting.filter((w) => w.id === book.id), [book])
  const working = busy || line.loop?.running === true
  const locked = working || line.loop?.paused === true
  return (
    <div className="flex flex-col gap-3">
      <button type="button" onClick={onBack} className="text-muted-foreground hover:text-foreground flex w-fit items-center gap-1.5 text-xs transition-colors duration-150">
        <ArrowLeft className="size-3.5 rtl:rotate-180" />
        {t(copy.back)}
      </button>
      <p className="text-sm font-medium">
        {isAr ? book.title.ar : book.title.en} · {t(copy.grade)} {book.grade.slice(1)}
      </p>
      <ol className="flex flex-col gap-1">
        {line.stages.map((s) => (
          <li key={s} className="flex items-baseline gap-2 text-sm">
            <span className="flex w-4 shrink-0 self-center">{book.stages[s] ? <Check className="size-3.5" /> : <span className="bg-foreground/20 ms-1 size-1.5 rounded-full" />}</span>
            <span className={cn("shrink-0", !book.stages[s] && s !== book.next && "text-muted-foreground")}>{word(stages, s, t)}</span>
            <span className="text-muted-foreground min-w-0 truncate text-xs">{detail(book, s, t)}</span>
          </li>
        ))}
      </ol>
      {book.unreadable ? (
        <Muted>
          {book.unreadable} {t(copy.unreadable)}
        </Muted>
      ) : null}
      {!line.remote && waits.some((w) => w.kind === "materials") ? <MaterialsView id={book.id} t={t} /> : null}
      {waits.filter((w) => w.kind !== "materials").map((w) => (
        <div key={w.kind} className="flex flex-col gap-1">
          <p className="text-sm">{word(kinds, w.kind, t)}</p>
          {w.texts.slice(0, 3).map((x) => (
            <p key={x} dir="auto" className="text-muted-foreground text-xs">
              {x}
            </p>
          ))}
          {w.kind === "pages" && !line.remote ? (
            <span>
              <Pill disabled={busy} onClick={() => void doing("decide", book.id, "retry")}>
                {t(copy.again)}
              </Pill>
            </span>
          ) : null}
        </div>
      ))}
      {line.remote ? null : (
        <>
          <ReviewView book={book} busy={working} doing={doing} t={t} />
          <div className="flex flex-wrap items-center gap-2">
            {book.step.can ? (
              <Pill variant="default" disabled={locked || started} onClick={() => void doing("run", book.id).then(setStarted)}>
                {t(copy.run)}
              </Pill>
            ) : null}
            {book.step.can && !book.fixed ? (
              <Pill disabled={busy} onClick={() => void doing(book.first ? "later" : "first", book.id)}>
                {t(book.first ? copy.later : copy.first)}
              </Pill>
            ) : null}
          </div>
          {started ? <Muted>{t(copy.started)}</Muted> : book.step.why && whys[book.step.why] ? <Muted>{t(whys[book.step.why])}</Muted> : null}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground text-xs">{t(copy.open)}</span>
            {(["same", "different"] as const).map((v) => (
              <Pill key={v} variant={book.person?.verdict === v ? "default" : "outline"} disabled={busy} onClick={() => void doing("decide", book.id, v)}>
                {t(copy[v])}
              </Pill>
            ))}
            {book.person?.on ? <span className="text-muted-foreground text-xs tabular-nums">{book.person.on}</span> : null}
          </div>
        </>
      )}
    </div>
  )
}
