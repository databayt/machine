"use client"

// textbook — R&D > Curriculum's two tabs: Books (a grade's books, then one book's nine stages and actions) and Waiting
// (what a person has to look at). Everything is read from kun's `textbook.mjs`; every write runs on a click only.
import { useCallback, useEffect, useState } from "react"

import type { Locale } from "@/components/local/config"
import { cn } from "@/lib/utils"

import { tr } from "../chat/config"
import { ErrorLine, Muted, Pill, type T, word } from "../support/parts"
import { type Act, act, loadLine } from "./actions"
import { BookView } from "./book"
import { copy, kinds, stages } from "./config"
import { type Book, type Line, booksOf, doneCount, gradesOf, groupWaiting } from "./pure"

/** While a book is being worked on, its state is read again this often. */
const REFRESH_MS = 60_000

export type Doing = (action: Act, id?: string, verdict?: "retry" | "same" | "different") => Promise<boolean>

export function TextbookPanel({ view, lang }: { view: "books" | "waiting"; lang: Locale }): React.JSX.Element {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const [line, setLine] = useState<Line | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [grade, setGrade] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setLine(await loadLine())
      setError(null)
    } catch (e) {
      setError(String(e))
    }
  }, [])
  useEffect(() => void load(), [load])
  const running = line?.loop?.running === true
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => void load(), REFRESH_MS)
    return () => clearInterval(timer)
  }, [running, load])

  const doing: Doing = async (action, id, verdict) => {
    setBusy(true)
    try {
      await act(action, id, verdict)
      await load()
      return true
    } catch (e) {
      setError(String(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  if (!line)
    return error ? (
      <div className="flex flex-col items-start gap-2">
        <Muted>{t(copy.failed)}</Muted>
        <ErrorLine error={error} />
        <Pill onClick={() => void load()}>{t(copy.retry)}</Pill>
      </div>
    ) : (
      <Muted>{t(copy.loading)}</Muted>
    )

  const book = open ? line.books.find((b) => b.id === open) : undefined
  const grades = gradesOf(line.books)
  const shown = grade ?? grades[0] ?? ""
  return (
    <div className="flex flex-col gap-2.5 font-sans">
      {line.remote ? <Muted>{t(copy.remote)}</Muted> : null}
      <ErrorLine error={error} />
      {book ? (
        <BookView key={book.id} book={book} line={line} isAr={isAr} t={t} busy={busy} doing={doing} onBack={() => setOpen(null)} />
      ) : view === "waiting" ? (
        <Waiting line={line} isAr={isAr} t={t} onOpen={setOpen} />
      ) : (
        <>
          <LoopLine line={line} t={t} busy={busy} doing={doing} />
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t(copy.grade)}>
            <span className="text-muted-foreground pe-1 text-xs">{t(copy.grade)}</span>
            {grades.map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={g === shown}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setGrade(g)}
                className={cn("rounded-full px-2.5 py-1 text-sm tabular-nums transition-colors duration-150", g === shown ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground")}
              >
                {g.slice(1)}
              </button>
            ))}
          </div>
          <ul className="divide-foreground/10 flex flex-col divide-y">
            {booksOf(line.books, shown).map((b) => (
              <Row key={b.id} onClick={() => setOpen(b.id)} title={isAr ? b.title.ar : b.title.en} note={b.next ? `${t(copy.next)}: ${word(stages, b.next, t)}` : t(copy.finished)} mark={b.first ? t(copy.isFirst) : null}>
                <Bar book={b} order={line.stages} />
              </Row>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

function Row({ onClick, title, note, mark, children }: { onClick: () => void; title: string; note: string; mark?: string | null; children?: React.ReactNode }) {
  return (
    <li>
      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onClick} className="hover:bg-foreground/[0.04] flex w-full min-w-0 items-center gap-3 py-2 text-start transition-colors duration-150">
        <span className="min-w-0 flex-1 truncate text-sm">
          {title}
          {mark ? <span className="text-muted-foreground"> · {mark}</span> : null}
        </span>
        <span className="text-muted-foreground max-w-[55%] truncate text-xs">{note}</span>
        {children}
      </button>
    </li>
  )
}

/** The nine stages as nine marks: filled when the files prove the stage. */
function Bar({ book, order }: { book: Book; order: string[] }) {
  return (
    <span role="img" aria-label={`${doneCount(book)}/${order.length}`} className="flex shrink-0 gap-0.5">
      {order.map((s) => (
        <span key={s} className={cn("h-3 w-1 rounded-full", book.stages[s] ? "bg-foreground" : "bg-foreground/15")} />
      ))}
    </span>
  )
}

function LoopLine({ line, t, busy, doing }: { line: Line; t: T; busy: boolean; doing: Doing }) {
  const loop = line.loop
  if (!loop) return null
  const says = loop.paused ? t(copy.paused) : loop.running ? t(copy.running) : `${t(copy.nightly)} ${loop.ticks.join(" · ")}`
  return (
    <div className="flex items-center gap-3">
      <span className="text-muted-foreground min-w-0 flex-1 text-xs">{says}</span>
      <Pill variant="ghost" disabled={busy} onClick={() => void doing(loop.paused ? "resume" : "pause")}>
        {t(loop.paused ? copy.resume : copy.pause)}
      </Pill>
    </div>
  )
}

function Waiting({ line, isAr, t, onOpen }: { line: Line; isAr: boolean; t: T; onOpen: (id: string) => void }) {
  const rows = groupWaiting(line.waiting, line.books)
  if (!rows.length) return <Muted>{t(copy.nothing)}</Muted>
  return (
    <ul className="divide-foreground/10 flex flex-col divide-y">
      {rows.map(({ kind, book, texts }) => (
        <Row key={`${kind}:${book.id}`} onClick={() => onOpen(book.id)} title={`${isAr ? book.title.ar : book.title.en} · ${t(copy.grade)} ${book.grade.slice(1)}`} note={`${word(kinds, kind, t)}${texts.length > 1 ? ` · ${texts.length}` : ""}`} />
      ))}
    </ul>
  )
}
