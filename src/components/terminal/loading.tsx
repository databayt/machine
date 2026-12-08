// terminal — the outline of the first screen: the launcher cards, one row each. The page's first screen waits on the app, so this stands in for it.
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

import { SHELL_TOP } from "../shell/grid"

/** The cards page's box: one scroller, clear of the floating menu button. */
export const CARDS_PAGE =
  "flex h-full min-h-0 min-w-0 flex-col gap-6 overflow-y-auto ps-[26px] pe-6 pb-6 pt-[max(4.5rem,calc(env(safe-area-inset-top)+3.75rem))] lg:ps-0 lg:pe-16 lg:pb-16"

/** The launcher cards alone: what the list shows until the lanes are read. */
export function TerminalCardsSkeleton() {
  return (
    <>
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} aria-hidden className="bg-background flex items-center gap-3 rounded-2xl p-4">
          <Skeleton className="size-10 shrink-0 rounded-xl" />
          <Skeleton className={i % 2 ? "h-4 w-1/4" : "h-4 w-1/3"} />
        </div>
      ))}
    </>
  )
}

/** The whole first screen: the page box with the cards' column. */
export function TerminalLoading() {
  return (
    <div className={cn(CARDS_PAGE, SHELL_TOP)}>
      <div className="flex w-full max-w-md flex-col gap-2">
        <TerminalCardsSkeleton />
      </div>
    </div>
  )
}
