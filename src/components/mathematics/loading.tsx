// mathematics — the index's outline: the intro line, then the section links. The page's first screen waits on the app, so this stands in for it.
import { Skeleton } from "@/components/ui/skeleton"

export function WalletSkeleton() {
  return (
    <div aria-hidden className="flex min-w-0 max-w-2xl flex-col gap-6">
      <Skeleton className="h-4 w-3/4" />
      <div className="flex flex-col gap-3">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className={i % 2 ? "h-6 w-40" : "h-6 w-52"} />
        ))}
      </div>
    </div>
  )
}
