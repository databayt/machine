// health — the outline of the page: two sections, each a label over one card (this app, then the health pass).
import { Skeleton } from "@/components/ui/skeleton"

export function HealthSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-10">
      {[0, 1].map((i) => (
        <div key={i} className="flex flex-col gap-3">
          <Skeleton className="h-4 w-28" />
          <div className="bg-background flex flex-col gap-3 rounded-2xl p-4">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-8 w-36 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  )
}
