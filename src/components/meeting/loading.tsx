// meeting — the call's outline: one video tile under the office crumbs. Also the route's fallback, so the page never opens blank.
import { Skeleton } from "@/components/ui/skeleton"

import { PageShell } from "../shell/page"

/** The tile grid alone: one tile, the way the call opens before anyone else has joined. */
export function MeetingSkeleton() {
  return (
    <div aria-hidden className="grid gap-2">
      <Skeleton className="aspect-video max-h-[70vh] w-full rounded-2xl" />
    </div>
  )
}

export default function MeetingLoading() {
  return (
    <PageShell crumbs={<div className="mb-4 h-5" aria-hidden />} title="Meeting" className="max-w-none pb-24">
      <MeetingSkeleton />
    </PageShell>
  )
}
