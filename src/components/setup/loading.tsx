// setup — the outline of the install wizard's screens. Also the route's fallback, so the page never opens blank.
import { Skeleton } from "@/components/ui/skeleton"

import { CardGrid } from "../shell/cards"
import { PageShell } from "../shell/page"

/** The cards of a grid (stages, or the steps of one stage): a name and a one-line hint each. */
export function SetupCardsSkeleton({ count = 6 }: { count?: number }) {
  return (
    <CardGrid>
      {Array.from({ length: count }, (_, i) => (
        <li key={i} aria-hidden className="bg-background flex min-w-0 flex-col gap-2 rounded-2xl p-4">
          <Skeleton className={i % 2 ? "h-4 w-1/3" : "h-4 w-1/2"} />
          <Skeleton className="h-3 w-3/4" />
        </li>
      ))}
    </CardGrid>
  )
}

/** The readiness card's head: the big number and the line beside it. */
export function SetupHeadSkeleton() {
  return (
    <div aria-hidden className="flex items-center gap-6">
      <Skeleton className="h-[4.5rem] w-40 shrink-0 rounded-xl" />
      <Skeleton className="h-5 w-1/2" />
    </div>
  )
}

/** The overview: the readiness card (the big number, the line, the buttons), then the cards. */
export function SetupSkeleton() {
  return (
    <>
      <div aria-hidden className="bg-background flex flex-col gap-5 rounded-2xl p-6">
        <SetupHeadSkeleton />
        <div className="border-border flex gap-2 border-t pt-5">
          <Skeleton className="h-9 w-28 rounded-full" />
          <Skeleton className="h-9 w-24 rounded-full" />
          <Skeleton className="h-9 w-24 rounded-full" />
        </div>
      </div>
      <SetupCardsSkeleton />
    </>
  )
}

/** One stage or one step opened: the counter card, then the cards under it. */
export function SetupStageSkeleton() {
  return (
    <>
      <div aria-hidden className="bg-background flex flex-col gap-4 rounded-2xl p-4">
        <Skeleton className="h-9 w-24" />
        <div className="flex gap-2">
          <Skeleton className="h-9 w-32 rounded-full" />
          <Skeleton className="h-9 w-24 rounded-full" />
        </div>
      </div>
      <SetupCardsSkeleton count={4} />
    </>
  )
}

/** One step opened: a card with its mark, name and status, then a button. */
export function SetupStepSkeleton() {
  return (
    <div aria-hidden className="bg-background flex flex-col gap-4 rounded-2xl p-4">
      <div className="flex items-start gap-3">
        <Skeleton className="size-5 shrink-0 rounded-full" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-3 w-1/4" />
        </div>
      </div>
      <Skeleton className="h-9 w-28 rounded-full" />
    </div>
  )
}

/** A label over one list of rows (a name, a smaller line): the agents and tools tab. */
export function SetupListSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-3">
      <Skeleton className="h-4 w-24" />
      <ul className="divide-border divide-y rounded-2xl bg-background">
        {Array.from({ length: 4 }, (_, i) => (
          <li key={i} className="flex flex-col gap-1.5 px-4 py-3">
            <Skeleton className={i % 2 ? "h-4 w-1/4" : "h-4 w-1/3"} />
            <Skeleton className="h-3 w-1/2" />
          </li>
        ))}
      </ul>
    </div>
  )
}

export default function SetupLoading() {
  return (
    <PageShell title="Setup">
      <SetupSkeleton />
    </PageShell>
  )
}
