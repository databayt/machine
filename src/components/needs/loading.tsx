// needs — the list's outline while the sources answer.
import { SkeletonList } from "@/components/atom/loading"

export function NeedsSkeleton() {
  return (
    <div className="bg-background rounded-2xl px-4 py-1.5">
      <SkeletonList items={4} />
    </div>
  )
}
