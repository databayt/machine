// contacts — the list's outline: the corner icons, the filter, then rows of a name and an address. Also the route's fallback, so the page never opens blank.
import { Skeleton } from "@/components/ui/skeleton"

import { PageShell } from "../shell/page"

/** The rows alone. */
export function ContactsSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="flex flex-col">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex flex-col gap-1.5 py-2 ps-1 pe-1">
          <Skeleton className={i % 2 ? "h-4 w-2/5" : "h-4 w-1/3"} />
          <Skeleton className={i % 2 ? "h-3 w-1/4" : "h-3 w-1/2"} />
        </div>
      ))}
    </div>
  )
}

export default function ContactsLoading() {
  return (
    <PageShell crumbs={<div className="mb-4 h-5" aria-hidden />} title="Contacts" className="max-w-3xl flex-1 gap-4">
      <div className="-mt-2 flex items-center justify-end gap-0.5">
        <Skeleton className="size-9 rounded-full" />
        <Skeleton className="size-9 rounded-full" />
      </div>
      <Skeleton className="h-9 w-full" />
      <ContactsSkeleton />
    </PageShell>
  )
}
