// model — the outline of the page: the intro line, then the two route cards. The page's first screen waits on the app, so this stands in for it.
import { Skeleton } from "@/components/ui/skeleton"

export function BrainSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-10">
      <Skeleton className="h-4 w-full max-w-xl" />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className="bg-background flex flex-col gap-3 rounded-2xl p-4">
            <Skeleton className="h-5 w-1/3" />
            <Skeleton className="h-3 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        ))}
      </div>
    </div>
  )
}
