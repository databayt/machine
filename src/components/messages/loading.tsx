// messages — the mail layout's outline: the mailboxes, the list with its heading, and the reading pane. Also the route's fallback, so the page never opens blank.
import { SkeletonList, SkeletonText } from "@/components/atom/loading"
import { Skeleton } from "@/components/ui/skeleton"

import { PageShell } from "../shell/page"

/** The rows of the list pane alone: what the list shows until its first answer. */
export function MailListSkeleton() {
  return <SkeletonList items={7} className="px-4" />
}

/** The reading pane's outline: the sender line, then the text. */
export function MailReaderSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 px-5 py-4">
      <div className="flex items-center gap-3">
        <Skeleton className="size-10 shrink-0 rounded-full" />
        <div className="flex flex-1 flex-col gap-1.5">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      </div>
      <SkeletonText lines={8} />
    </div>
  )
}

export default function MailLoading() {
  return (
    <PageShell fill title="Messages">
      <div className="border-border/60 flex min-h-0 flex-1 overflow-hidden lg:border-t">
        <aside className="bg-muted/40 border-border/60 hidden min-h-0 w-58 shrink-0 flex-col gap-3 border-e p-4 lg:flex">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className={i % 2 ? "h-4 w-2/3" : "h-4 w-1/2"} />
          ))}
        </aside>
        <section className="border-border/60 flex min-h-0 w-full shrink-0 flex-col border-e lg:w-[380px]">
          <header className="flex shrink-0 flex-col gap-1.5 px-4 py-3">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-3 w-40" />
          </header>
          <MailListSkeleton />
        </section>
        <section className="hidden min-h-0 min-w-0 flex-1 flex-col lg:flex" />
      </div>
    </PageShell>
  )
}
