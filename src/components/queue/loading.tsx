"use client"

// queue — the outline of column two and the content, from the same size constants as the real panes. Also the
// route's fallback.
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

import { Delayed } from "../messages/loading"
import { BAR, COL, glass, LIST_HEAD, LIST_TOP, ROW } from "../messages/styles"

/** The rows alone: a group heading and four emails of name, subject, two preview lines and a chip. */
export function QueueRowsSkeleton() {
  return (
    <Delayed>
      <div className="min-h-0 flex-1 overflow-hidden" aria-hidden>
        <Skeleton className="mx-5 mt-3 mb-1 h-4 w-20" />
        <ul className={ROW.list}>
          {Array.from({ length: 4 }, (_, i) => (
            <li key={i} className={ROW.item}>
              <div className={ROW.button}>
                <span className={ROW.dot} />
                <span className={ROW.col}>
                  <span className={ROW.line}>
                    <Skeleton className={cn("h-3.5", i % 2 ? "w-1/2" : "w-2/3")} />
                  </span>
                  <span className={ROW.line}>
                    <Skeleton className="h-3.5 w-3/4" />
                  </span>
                  <span className="flex h-10 flex-col justify-center gap-2">
                    <Skeleton className="h-3 w-full" />
                    <Skeleton className="h-3 w-5/6" />
                  </span>
                  <Skeleton className="mt-0.5 h-5 w-16 rounded-full" />
                </span>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Delayed>
  )
}

export default function QueueLoading() {
  return (
    <>
      <section className={cn("border-border/60 flex min-h-0 w-full shrink-0 flex-col border-e", COL.list)} aria-hidden>
        <header className={cn(LIST_HEAD, glass)}>
          <div className={LIST_TOP}>
            <Skeleton className="size-8 shrink-0 rounded-md" />
            <div className="flex min-w-0 flex-1 flex-col gap-1 px-1 pt-1">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-3 w-24" />
            </div>
            <Skeleton className="size-8 shrink-0 rounded-md" />
          </div>
          <Skeleton className="h-9 w-48 rounded-full" />
        </header>
        <QueueRowsSkeleton />
      </section>
      <section className="hidden min-h-0 min-w-0 flex-1 flex-col lg:flex" aria-hidden>
        <div className={cn(BAR.cls, BAR.h, glass, "box-border")} />
      </section>
    </>
  )
}
