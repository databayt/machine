// repositories — the outline of the folder tiles (or the list rows) under a section name. Also the route's fallback, so the page never opens blank.
import { Skeleton } from "@/components/ui/skeleton"

import { PageShell } from "../shell/page"

export function RepositoriesSkeleton({ view = "grid" }: { view?: "grid" | "list" }) {
  return (
    <section className="flex flex-col gap-3" aria-hidden>
      <Skeleton className="h-3 w-20" />
      {view === "grid" ? (
        <div className="flex flex-wrap content-start gap-x-10 gap-y-3 lg:ps-4">
          {Array.from({ length: 12 }, (_, i) => (
            <div key={i} className="flex w-16 flex-col items-center gap-1.5 py-2">
              <Skeleton className="size-14 rounded-lg" />
              <Skeleton className="h-3 w-12" />
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="flex items-center gap-3 px-2 py-1.5">
              <Skeleton className="size-9 rounded-lg" />
              <Skeleton className="h-4 w-28" />
              <Skeleton className={i % 2 ? "h-3 w-1/3" : "h-3 w-1/2"} />
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

export default function RepositoriesLoading() {
  return (
    <PageShell title="Repos" aside={<Skeleton className="h-6 w-12" />}>
      <RepositoriesSkeleton />
    </PageShell>
  )
}
