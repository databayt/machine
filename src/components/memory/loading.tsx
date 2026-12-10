// memory — the outline of the list under the screen, also the route's fallback so the page never opens blank.
import { Skeleton } from "@/components/ui/skeleton"

import { PageShell } from "../shell/page"

export function MemorySkeleton() {
  return (
    <ul className="flex flex-col gap-1" aria-hidden>
      {Array.from({ length: 7 }, (_, i) => (
        <li key={i} className="flex flex-col gap-1.5 px-3 py-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className={i % 2 ? "h-3 w-2/3" : "h-3 w-1/2"} />
        </li>
      ))}
    </ul>
  )
}

export default function MemoryLoading() {
  return (
    <PageShell title="Memory" className="max-w-3xl flex-1">
      <MemorySkeleton />
    </PageShell>
  )
}
