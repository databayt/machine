// settings — the outline of the cards (the first screen) or of the general form. Also the route's fallback, so the page never opens blank.
import { Skeleton } from "@/components/ui/skeleton"

import { CardGrid } from "../shell/cards"
import { PageShell } from "../shell/page"

/** The grid of cards alone: a name and a one-line hint each. */
export function SettingsCardsSkeleton() {
  return (
    <CardGrid>
      {Array.from({ length: 6 }, (_, i) => (
        <li key={i} aria-hidden className="bg-background flex min-w-0 flex-col gap-2 rounded-2xl p-4">
          <Skeleton className={i % 2 ? "h-4 w-1/3" : "h-4 w-1/2"} />
          <Skeleton className="h-3 w-3/4" />
        </li>
      ))}
    </CardGrid>
  )
}

/** The general form's fields and the sections under them. */
export function SettingsFormSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-6">
      {[0, 1].map((i) => (
        <div key={i} className="flex flex-col gap-2">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-10 w-full rounded-xl" />
        </div>
      ))}
      <div className="flex items-center justify-between gap-4">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-8 w-32 rounded-full" />
      </div>
    </div>
  )
}

export default function SettingsLoading() {
  return (
    <PageShell title="Settings">
      <SettingsCardsSkeleton />
    </PageShell>
  )
}
