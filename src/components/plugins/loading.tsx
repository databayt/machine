// plugins — the outline of the card grid, or of one opened item. Also the route's fallback, so the page never opens blank.
import { SkeletonDetail } from "@/components/atom/loading"
import { Skeleton } from "@/components/ui/skeleton"

import { PageShell } from "../shell/page"

export function PluginsSkeleton({ item }: { item?: boolean }) {
  if (item) return <SkeletonDetail />
  return (
    <>
      <Skeleton className="h-9 w-40" />
      <section className="flex flex-col gap-3" aria-hidden>
        <Skeleton className="h-5 w-24" />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="bg-background flex items-start gap-3 rounded-2xl p-4">
              <Skeleton className="size-10 shrink-0 rounded-xl" />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-2/3" />
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  )
}

export default function PluginsLoading() {
  return (
    <PageShell title="Plugins" className="max-w-6xl">
      <PluginsSkeleton />
    </PageShell>
  )
}
