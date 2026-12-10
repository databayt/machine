// accounts — the outline of the screen: groups of rows, or one plan. Also the route's fallback, so the page never opens blank.
import { SkeletonDetail, SkeletonList } from "@/components/atom/loading"
import { Skeleton } from "@/components/ui/skeleton"

import { PageShell } from "../shell/page"

export function AccountsSkeleton({ item }: { item?: boolean }) {
  if (item) return <SkeletonDetail />
  return (
    <div className="flex flex-col gap-6">
      {[4, 3].map((items) => (
        <div key={items} className="flex flex-col">
          <Skeleton className="mb-1 h-3 w-20" />
          <SkeletonList items={items} />
        </div>
      ))}
    </div>
  )
}

export default function AccountsLoading() {
  return (
    <PageShell title="Accounts" className="max-w-3xl">
      <AccountsSkeleton />
    </PageShell>
  )
}
