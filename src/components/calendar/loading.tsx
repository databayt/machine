// calendar — the week's outline: the heading and its two steps, then the grid's day columns. Also the route's fallback, so the page never opens blank.
import { Skeleton } from "@/components/ui/skeleton"

import { PageShell } from "../shell/page"

/** The grid alone: a row of day heads and seven columns with a few events. */
function CalendarSkeleton() {
  return (
    <div className="grid grid-cols-7 gap-x-2">
      {Array.from({ length: 7 }, (_, d) => (
        <div key={d} className="flex min-w-0 flex-col gap-3">
          <Skeleton className="mx-auto h-4 w-3/4" />
          <div className="flex flex-col gap-4 pt-2">
            {Array.from({ length: (d % 3) + 1 }, (_, e) => (
              <Skeleton key={e} className={e % 2 ? "h-10 w-full" : "h-16 w-full"} />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

export default function CalendarLoading() {
  return (
    // The same placeholder the shell draws while the breadcrumb itself waits for the address.
    <PageShell crumbs={<div className="mb-4 h-5" aria-hidden />} title="Calendar" className="max-w-6xl gap-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="size-8 rounded-full" />
        <Skeleton className="size-8 rounded-full" />
      </div>
      <CalendarSkeleton />
    </PageShell>
  )
}
