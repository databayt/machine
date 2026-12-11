// meeting — the call's outline: one video tile on the dark stage. Also the route's fallback, so the page never opens blank.
import { Skeleton } from "@/components/ui/skeleton"

/** The tile alone: one tile, the way the call opens before anyone else has joined. */
export function MeetingSkeleton() {
  return (
    <div aria-hidden className="grid w-full">
      <Skeleton className="aspect-video max-h-[70vh] w-full rounded-2xl bg-neutral-800" />
    </div>
  )
}

export default function MeetingLoading() {
  return (
    <div aria-hidden className="flex min-h-0 min-w-0 flex-1 items-center justify-center">
      <Skeleton className="m-3 h-[calc(100%-1.5rem)] flex-1 rounded-xl" />
    </div>
  )
}
