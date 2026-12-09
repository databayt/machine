// registry — the outline of the machine list: the search box, the pool line, then one panel of rows. Also the route's fallback, so the page never opens blank.
import { SkeletonDetail } from "@/components/atom/loading"
import { Skeleton } from "@/components/ui/skeleton"

import { PageShell } from "../shell/page"

/** The panel of rows alone (the same panel the real list sits in), or one machine's detail. */
export function MachinesSkeleton({ item }: { item?: boolean }) {
  if (item) return <SkeletonDetail />
  return (
    <ul aria-hidden className="bg-background divide-border/60 divide-y overflow-hidden rounded-2xl">
      {Array.from({ length: 5 }, (_, i) => (
        <li key={i} className="flex items-center gap-3 p-3">
          <Skeleton className="size-9 shrink-0 rounded-full" />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton className={i % 2 ? "h-4 w-2/5" : "h-4 w-1/3"} />
            <Skeleton className={i % 2 ? "h-3 w-1/4" : "h-3 w-1/2"} />
          </div>
        </li>
      ))}
    </ul>
  )
}

export default function MachinesLoading() {
  return (
    <PageShell title="Registry" className="max-w-4xl gap-6">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-10 w-full max-w-sm rounded-xl" />
        <Skeleton className="h-4 w-64" />
      </div>
      <MachinesSkeleton />
    </PageShell>
  )
}
