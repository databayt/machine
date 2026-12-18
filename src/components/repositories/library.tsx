"use client"

import { useState } from "react"

import { BlurImg } from "@/components/atom/blur-media"
import type { Locale } from "@/components/local/config"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

import { bookFile, SHELVES, type Book } from "./books"
import { copy, tr } from "./config"

/** The grounds of the jackets that have no picture, picked by the book's name so each keeps its colour. */
const GROUNDS = ["#1a1a2e", "#3b2f2f", "#1f3a34", "#40304f"]

/**
 * A cover that reads as a book and not as a picture: databayt/hogwarts' BookJacket (library/book-jacket.tsx). The crease and
 * the light beside it are on the physical left in Arabic too, because the printed spine of the artwork is there.
 */
function Jacket({ book, className }: { book: Book; className?: string }) {
  const [failed, setFailed] = useState(false)
  return (
    <span
      className={cn("relative block aspect-[2/3] overflow-hidden rounded-l-[2px] rounded-r-md shadow-md", className)}
      style={{ backgroundColor: GROUNDS[book.slug.length % GROUNDS.length] }}
    >
      {book.bare || failed ? (
        <span dir="auto" className="flex size-full flex-col items-center justify-center p-3 text-center">
          <span className="line-clamp-4 text-sm font-bold text-white">{book.title}</span>
          <span className="mt-1 line-clamp-2 text-xs text-white/70">{book.author}</span>
        </span>
      ) : (
        <span className="block size-full" onErrorCapture={() => setFailed(true)}>
          <BlurImg url={bookFile(book.slug, "cover.webp")} className="size-full object-cover" />
        </span>
      )}
      <span className="pointer-events-none absolute inset-y-0 left-0 w-[3%] bg-gradient-to-r from-black/45 to-black/5" />
      <span className="pointer-events-none absolute inset-y-0 left-[3%] w-[5%] bg-gradient-to-r from-white/45 to-transparent" />
      <span className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-black/10 ring-inset dark:ring-white/10" />
    </span>
  )
}

/** The books, a row for each shelf as in the hogwarts library. A click shows what to read one for. */
export function Library({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const [open, setOpen] = useState<Book | null>(null)
  return (
    <>
      {SHELVES.map((s) => (
        <section key={s.id} aria-label={t(s.name)} className="flex min-w-0 flex-col gap-3">
          <h2 className="text-muted-foreground text-xs font-medium">{t(s.name)}</h2>
          <ul className="no-scrollbar flex snap-x gap-4 overflow-x-auto pb-3">
            {s.books.map((b) => (
              <li key={b.slug} className="w-28 shrink-0 snap-start sm:w-32">
                <button type="button" onClick={() => setOpen(b)} aria-label={`${b.title}, ${b.author}`} title={t(b.why)} className="block w-full rounded-r-md outline-none focus-visible:ring-2 focus-visible:ring-foreground/30">
                  <Jacket book={b} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <Dialog open={open !== null} onOpenChange={(v) => !v && setOpen(null)}>
        {open && (
          <DialogContent className="flex gap-5">
            <Jacket book={open} className="w-28 shrink-0 self-start" />
            <div className="flex min-w-0 flex-col gap-1.5">
              <DialogTitle dir="auto">{open.title}</DialogTitle>
              <p dir="auto" className="text-muted-foreground text-sm">
                {open.author}
              </p>
              <DialogDescription className="text-foreground mt-2">{t(open.why)}</DialogDescription>
              {open.pdf && (
                <a href={bookFile(open.slug, "book.pdf")} target="_blank" rel="noreferrer" className="mt-2 text-sm font-medium underline-offset-2 hover:underline">
                  {t(copy.openPdf)}
                </a>
              )}
            </div>
          </DialogContent>
        )}
      </Dialog>
    </>
  )
}
