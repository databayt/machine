// brainstorm — the outline of a seat or a site page: the strip (Back on one side, the control on the other) over the content box.
// The native webview is not drawn here: the slot is placed only by the real page, so this never covers it or measures it.
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

import { SHELL_TOP } from "../shell/grid"

/** `full`: a seat's first screen (it opens filling the window); otherwise the windowed page of `PageView`. */
export function WebLoading({ full }: { full?: boolean }) {
  return (
    <section
      aria-busy="true"
      className={cn(
        "flex min-h-0 min-w-0 flex-col",
        full
          ? "fixed inset-0 z-[100] bg-background pt-[env(safe-area-inset-top)]"
          : `h-full ps-[26px] pe-6 pb-6 pt-[max(4.5rem,calc(env(safe-area-inset-top)+3.75rem))] lg:ps-0 lg:pe-16 lg:pb-16 ${SHELL_TOP}`,
      )}
    >
      <div className={cn("flex min-h-9 items-center justify-between gap-4 pb-3", full && "px-4 pt-2")}>
        <Skeleton className="h-4 w-16" />
        {full && <Skeleton className="h-4 w-20" />}
      </div>
      <div className="min-h-0 flex-1 bg-background" />
    </section>
  )
}
