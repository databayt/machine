// sessions — the outline of one day's panel: rows of an icon, a title and a smaller line. The page's first screen waits on the disk, so this stands in for it.
import { Skeleton } from "@/components/ui/skeleton"

export function SessionsSkeleton() {
  return (
    <ul aria-hidden className="bg-background divide-border/60 divide-y overflow-hidden rounded-2xl">
      {[0, 1, 2].map((i) => (
        <li key={i} className="flex items-center gap-4 px-4 py-3.5">
          <Skeleton className="size-10 shrink-0 rounded-xl" />
          <span className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </span>
        </li>
      ))}
    </ul>
  )
}
