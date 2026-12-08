// engine — the outline of the page: three cards (version and update, health, live state), each a label over a body.
import { Skeleton } from "@/components/ui/skeleton"

export function EngineSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-10">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex flex-col gap-3">
          <Skeleton className="h-4 w-36" />
          <div className="bg-background flex flex-col gap-3 rounded-2xl p-4">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  )
}
