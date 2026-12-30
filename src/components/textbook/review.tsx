"use client"

// textbook — the pages that hold a finished book back. Each number opens the printed page; when unreadable print is all
// that is left, a person's click accepts those pages with their mark in the text.
import { useState } from "react"

import { openUrl } from "../sales/actions"
import { ErrorLine, Muted, Pill, type T } from "../support/parts"
import { copy } from "./config"
import type { Doing } from "./content"
import { type Book, scanUrl } from "./pure"

export function ReviewView({ book, busy, doing, t }: { book: Book; busy: boolean; doing: Doing; t: T }): React.JSX.Element | null {
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  if (done) return <Muted>{t(copy.accepted)}</Muted>
  if (!book.review) return null
  const { open, unreadable, ask } = book.review
  const row = (label: string, pages: number[]) =>
    pages.length ? (
      <div className="flex flex-col gap-1">
        <Muted>{label}</Muted>
        <div className="flex flex-wrap gap-1">
          {pages.map((n) => {
            const url = scanUrl(book.id, n)
            return (
              <button key={n} type="button" disabled={!url} onClick={() => url && void openUrl(url).catch((e) => setError(String(e)))} aria-label={`${t(copy.openLink)}: ${n}`} className="bg-muted text-muted-foreground hover:text-foreground rounded-full px-2 py-0.5 text-xs tabular-nums transition-colors duration-150">
                {n}
              </button>
            )
          })}
        </div>
      </div>
    ) : null
  return (
    <div className="flex flex-col gap-2">
      <ErrorLine error={error} />
      {row(t(copy.openPages), open)}
      {row(t(copy.badPrint), unreadable)}
      {ask ? (
        <span>
          <Pill disabled={busy} onClick={() => void doing("decide", book.id, "reviewed").then(setDone)}>
            {t(copy.accept)}
          </Pill>
        </span>
      ) : null}
    </div>
  )
}
