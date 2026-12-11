// needs — the list's outline while the sources answer.
import { SkeletonList } from "@/components/atom/loading"

import { PageShell } from "../shell/page"

export function NeedsSkeleton() {
  return (
    <div className="bg-background rounded-2xl px-4 py-1.5">
      <SkeletonList items={4} />
    </div>
  )
}

export default function NeedsLoading() {
  return (
    <PageShell title="Needs you" className="max-w-3xl gap-4">
      <NeedsSkeleton />
    </PageShell>
  )
}
