// issues — the outline of the first screen: the banner card over the card of steps. Also the route's fallback, so the page never opens blank.
import { Skeleton } from "@/components/ui/skeleton"

import { PageShell } from "../shell/page"

export default function IssuesLoading() {
  return (
    <PageShell title="Issues" className="max-w-6xl">
      <div aria-busy="true" className="flex min-w-0 flex-col gap-10">
        <div className="flex h-[9.1875rem] flex-col justify-between rounded-md border border-border/60 bg-background p-4">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-8 w-32" />
        </div>
        <div className="flex flex-col gap-5 rounded-2xl bg-background p-6 lg:me-[20rem] lg:mt-8">
          {["w-3/4", "w-2/3", "w-1/2"].map((w) => (
            <div key={w} className="flex items-center gap-4">
              <Skeleton className="size-6 rounded-full" />
              <Skeleton className={`h-4 ${w}`} />
            </div>
          ))}
        </div>
      </div>
    </PageShell>
  )
}
