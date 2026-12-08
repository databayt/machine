// install — the outline of the first screen: the lead line, the progress bar, the headline, then the checklist. Also the route's fallback, so the page never opens blank.
import { Skeleton } from "@/components/ui/skeleton"

import { PageShell } from "../shell/page"

export function InstallSkeleton() {
  return (
    <div aria-hidden className="mx-auto flex w-full max-w-xl flex-col gap-5">
      <Skeleton className="h-5 w-3/4" />
      <Skeleton className="h-1 w-full rounded-full" />
      <Skeleton className="h-6 w-1/2" />
      <div className="flex flex-col gap-2">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex items-center gap-2">
            <Skeleton className="size-4 shrink-0 rounded-full" />
            <Skeleton className={i % 2 ? "h-4 w-1/3" : "h-4 w-2/5"} />
          </div>
        ))}
      </div>
    </div>
  )
}

export default function InstallLoading() {
  return (
    <PageShell title="Install">
      <InstallSkeleton />
    </PageShell>
  )
}
