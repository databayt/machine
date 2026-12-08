// support — the home's outline: three rows of an icon, a label and a count. Also the route's fallback, so the page never opens blank.
import { SkeletonList } from "@/components/atom/loading"
import { Skeleton } from "@/components/ui/skeleton"

import { PageShell } from "../shell/page"

/** The body alone: the home's three rows, or the rows of a case list for any other view. */
export function SupportSkeleton({ home = true }: { home?: boolean }) {
  if (!home) return <SkeletonList items={6} />
  return (
    <div aria-hidden className="flex w-full flex-col">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-3 py-2.5">
          <Skeleton className="size-5 shrink-0 rounded-md" />
          <Skeleton className={i % 2 ? "h-4 w-24" : "h-4 w-32"} />
          <Skeleton className="ms-auto h-4 w-6" />
        </div>
      ))}
    </div>
  )
}

export default function SupportLoading() {
  return (
    <PageShell title="Support">
      <SupportSkeleton />
    </PageShell>
  )
}
