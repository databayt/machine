// jobs — the list's outline: the summary line, then two groups of rows. Also the route's fallback, so the page never opens blank.
import { SkeletonDetail, SkeletonList } from "@/components/atom/loading"
import { Skeleton } from "@/components/ui/skeleton"

import { PageShell } from "../shell/page"

export function JobsSkeleton({ item }: { item?: boolean }) {
  if (item) return <SkeletonDetail />
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-4 w-48" />
      {[5, 3].map((items) => (
        <div key={items} className="flex flex-col">
          <Skeleton className="mb-1 h-3 w-20" />
          <SkeletonList items={items} />
        </div>
      ))}
    </div>
  )
}

export default function JobsLoading() {
  return (
    <PageShell title="Jobs" className="max-w-6xl">
      <JobsSkeleton />
    </PageShell>
  )
}
