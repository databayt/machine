// config — the outline of the page: a few sections, each a label over one card. The page's first screen waits on the app, so this stands in for it.
import { Skeleton } from "@/components/ui/skeleton"

export function ConfigSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-10">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex flex-col gap-3">
          <Skeleton className="h-4 w-32" />
          <div className="bg-background flex flex-col gap-3 rounded-2xl p-4">
            <Skeleton className="h-3 w-40" />
            <Skeleton className="h-10 w-full rounded-full" />
          </div>
        </div>
      ))}
    </div>
  )
}
