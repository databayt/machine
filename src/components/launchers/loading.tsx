// launchers — the outline of the page: the intro line, then one row per launcher. The page's first screen waits on the app, so this stands in for it.
import { Skeleton } from "@/components/ui/skeleton"

/** The rows alone: the same list the real page draws once the launchers are read. */
export function LaunchersRowsSkeleton() {
  return (
    <ul aria-hidden className="divide-border divide-y rounded-2xl bg-background">
      {Array.from({ length: 5 }, (_, i) => (
        <li key={i} className="flex items-center gap-4 px-4 py-3">
          <Skeleton className="size-9 shrink-0 rounded-lg" />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton className={i % 2 ? "h-4 w-1/4" : "h-4 w-1/3"} />
            <Skeleton className="h-3 w-1/2" />
          </div>
          <Skeleton className="h-6 w-11 shrink-0 rounded-full" />
        </li>
      ))}
    </ul>
  )
}

export function LaunchersSkeleton() {
  return (
    <>
      <Skeleton aria-hidden className="h-4 w-full max-w-xl" />
      <LaunchersRowsSkeleton />
    </>
  )
}
