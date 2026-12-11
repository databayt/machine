// calendar — the pane's outline: the bar, the title and a week of columns. Also the route's fallback, so the page never opens blank.
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

import { BAR, glass } from "../messages/styles"

export default function CalendarLoading() {
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col" aria-busy>
      <div className={cn(BAR.cls, BAR.h, glass, "box-border justify-between")}>
        <Skeleton className="size-8 rounded-md" />
        <Skeleton className="h-7 w-44 rounded-lg" />
        <Skeleton className="h-7 w-28 rounded-full" />
      </div>
      <Skeleton className="mx-5 mt-3 mb-2 h-8 w-48" />
      <div className="grid min-h-0 flex-1 grid-cols-7 gap-x-2 px-5 pt-2">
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
    </section>
  )
}
