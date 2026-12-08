// The loading shapes the screens share, so a page opens as its own outline and never blank. Ported from hogwarts' atom/loading.
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

const times = (n: number) => Array.from({ length: n }, (_, i) => i)

/** Rows of a flat list: a dot, a title, a smaller line under it. */
export function SkeletonList({ items = 6, className }: { items?: number; className?: string }) {
  return (
    <div className={cn("flex flex-col", className)}>
      {times(items).map((i) => (
        <div key={i} className="flex items-start gap-3 py-2">
          <Skeleton className="mt-2 size-2 shrink-0 rounded-full" />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5 py-1">
            <Skeleton className={cn("h-4", i % 2 ? "w-2/5" : "w-1/3")} />
            <Skeleton className={cn("h-3", i % 2 ? "w-1/4" : "w-1/2")} />
          </div>
        </div>
      ))}
    </div>
  )
}

/** Lines of text: a log, a paragraph. */
export function SkeletonText({ lines = 4, className }: { lines?: number; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {times(lines).map((i) => (
        <Skeleton key={i} className={cn("h-3", i === lines - 1 ? "w-1/2" : i % 2 ? "w-11/12" : "w-full")} />
      ))}
    </div>
  )
}

/** One item opened: its name, then a card of labels and values. */
export function SkeletonDetail({ fields = 6, className }: { fields?: number; className?: string }) {
  return (
    <div className={cn("flex max-w-3xl flex-col gap-4", className)}>
      <Skeleton className="h-5 w-1/3" />
      <div className="bg-background flex flex-col gap-3 rounded-2xl p-4">
        <Skeleton className="h-4 w-3/4" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {times(fields).map((i) => (
            <div key={i} className="flex flex-col gap-1.5">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-4 w-24" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
