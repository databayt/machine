// contacts — column 2 and the content pane's outline (the mailbox column is the office layout's). Also the route's fallback.
import { cn } from "@/lib/utils"
import { Skeleton } from "@/components/ui/skeleton"

import { BAR, COL, glass, LIST_HEAD, LIST_TOP } from "../messages/styles"

/** The rows alone. */
export function ContactsSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <ul className="px-2 py-1" aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="flex items-center gap-2.5 px-2 py-1.5">
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <span className="flex flex-1 flex-col gap-1.5">
            <Skeleton className={i % 2 ? "h-3.5 w-2/5" : "h-3.5 w-1/3"} />
            <Skeleton className={i % 2 ? "h-3 w-1/4" : "h-3 w-1/2"} />
          </span>
        </li>
      ))}
    </ul>
  )
}

export default function ContactsLoading() {
  return (
    <>
      <section className={cn("border-border/60 flex min-h-0 w-full shrink-0 flex-col border-e", COL.list)} aria-hidden>
        <header className={cn(LIST_HEAD, glass)}>
          <div className={LIST_TOP}>
            <Skeleton className="size-8 shrink-0 rounded-md" />
            <div className="flex min-w-0 flex-1 flex-col gap-1 px-1 pt-1">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-3 w-20" />
            </div>
            <Skeleton className="size-8 shrink-0 rounded-md" />
          </div>
          <Skeleton className="h-8 w-full rounded-md" />
        </header>
        <ContactsSkeleton />
      </section>
      <section className="hidden min-h-0 min-w-0 flex-1 flex-col lg:flex" aria-hidden>
        <div className={cn(BAR.cls, BAR.h, glass, "box-border")}>
          <span className="flex-1" />
          <Skeleton className="mx-0.5 size-5 rounded" />
          <Skeleton className="mx-0.5 size-5 rounded" />
        </div>
        <div className="flex flex-col items-center gap-3 px-6 py-8">
          <Skeleton className="size-24 rounded-full" />
          <Skeleton className="h-6 w-40" />
        </div>
      </section>
    </>
  )
}
