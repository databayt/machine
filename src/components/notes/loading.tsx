// notes — the outline of the tiles, or of one open note's text. Also the route's fallback, so the page never opens blank.
import { SkeletonText } from "@/components/atom/loading"
import { Skeleton } from "@/components/ui/skeleton"

import { PageShell } from "../shell/page"

export function NotesSkeleton({ item }: { item?: boolean }) {
  if (item) return <SkeletonText lines={8} />
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {Array.from({ length: 8 }, (_, i) => (
        <Skeleton key={i} className="aspect-[4/5] rounded-2xl" />
      ))}
    </div>
  )
}

export default function NotesLoading() {
  return (
    <PageShell crumbs={<div className="mb-4 h-5" aria-hidden />} title="Notes" className="max-w-3xl flex-1 gap-4">
      <div className="-mt-2 flex items-center justify-end gap-0.5">
        <Skeleton className="size-9 rounded-full" />
        <Skeleton className="size-9 rounded-full" />
      </div>
      <NotesSkeleton />
    </PageShell>
  )
}
