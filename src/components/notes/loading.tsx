"use client"

// notes — the outline of column two and the content, drawn from the same size constants as the real panes
// (the mail styles). Also the route's fallback; the mailbox column is the office layout's own.
import { SkeletonText } from "@/components/atom/loading"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

import { Delayed } from "../messages/loading"
import { BAR, COL, glass, LIST_HEAD, LIST_TOP } from "../messages/styles"

/** The rows of the list alone: two group headings with three notes each. */
export function NotesListSkeleton() {
  return (
    <Delayed>
      <div className="flex-1 overflow-hidden px-2" aria-hidden>
        {[0, 1].map((g) => (
          <div key={g}>
            <Skeleton className="mx-3 mt-4 mb-2 h-4 w-24" />
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="border-border/50 flex flex-col gap-1.5 border-b px-3 py-2.5 last:border-0">
                <Skeleton className={cn("h-3.5", i % 2 ? "w-1/2" : "w-2/3")} />
                <Skeleton className="h-3 w-5/6" />
                <Skeleton className="h-3 w-1/4" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </Delayed>
  )
}

/** The text of one open note, while it is read. */
export function EditorSkeleton() {
  return (
    <div className="px-8 py-6">
      <SkeletonText lines={8} />
    </div>
  )
}

export default function NotesLoading() {
  return (
    <>
      <section className={cn("border-border/60 flex min-h-0 w-full shrink-0 flex-col border-e", COL.list)}>
        <header className={cn(LIST_HEAD, glass)} aria-hidden>
          <div className={LIST_TOP}>
            <Skeleton className="size-8 shrink-0 rounded-md" />
            <div className="flex min-w-0 flex-1 flex-col gap-1 px-1 pt-1">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-3 w-16" />
            </div>
            <Skeleton className="size-8 shrink-0 rounded-md" />
          </div>
        </header>
        <NotesListSkeleton />
      </section>
      <section className="hidden min-h-0 min-w-0 flex-1 flex-col lg:flex">
        <div className={cn(BAR.cls, BAR.h, glass, "box-border")} aria-hidden>
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="mx-0.5 size-5 shrink-0 rounded" />
          ))}
        </div>
      </section>
    </>
  )
}
