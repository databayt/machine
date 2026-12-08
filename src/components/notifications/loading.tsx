// notifications — the feed's outline: one card of rows. Also the route's fallback, so the page never opens blank.
import { SkeletonList } from "@/components/atom/loading"

import { PageShell } from "../shell/page"

export function NotificationsSkeleton() {
  return (
    <div className="bg-background rounded-2xl px-4 py-1.5">
      <SkeletonList items={5} />
    </div>
  )
}

export default function NotificationsLoading() {
  return (
    <PageShell title="Notifications" className="max-w-3xl gap-4">
      <NotificationsSkeleton />
    </PageShell>
  )
}
