// mathematics — the Wallet's outline while it is read: the first column's rows, then a title and its text.
import { Skeleton } from "@/components/ui/skeleton"

export function WalletSkeleton() {
  return (
    <div aria-hidden className="flex min-w-0 gap-12">
      <div className="flex w-40 shrink-0 flex-col gap-3 pt-2">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <Skeleton key={i} className={i % 2 ? "h-4 w-20" : "h-4 w-28"} />
        ))}
      </div>
      <div className="flex w-96 min-w-0 flex-col gap-5">
        <Skeleton className="h-12 w-3/4" />
        <div className="flex flex-col gap-3">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-11/12" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </div>
    </div>
  )
}
