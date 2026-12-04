import { Suspense } from "react"

import { cn } from "@/lib/utils"

import { BackButton } from "./back"
import { SHELL_TOP } from "./grid"

/**
 * The work area: bare. No title, no description, no toolbar, no tab row: the sidebar is the breadcrumb
 * and the content is the whole screen. `title` is only the screen's accessible name. A full-height
 * column whose content region is the one scroller (the frame around it does not scroll); below `lg`
 * it clears the floating menu button, on `lg` it sits level with the sidebar.
 */
export function PageShell({
  title,
  className,
  aside,
  crumbs,
  flush,
  fill,
  children,
}: {
  /** The screen's accessible name; never drawn. */
  title: string
  className?: string
  /** Quiet controls on Back's line, right after it (Root's view toggle). */
  aside?: React.ReactNode
  /** A breadcrumb of the screen's own, drawn in place of Back (the office behind the mail icon). */
  crumbs?: React.ReactNode
  /** No side padding: the content runs edge to edge (Root's tiles and Finder). */
  flush?: boolean
  /** A whole-screen app (Mail): no Back, no bottom padding, the panes inside scroll on their own. */
  fill?: boolean
  children: React.ReactNode
}) {
  if (fill)
    return (
      <section aria-label={title} className={cn("flex h-full min-h-0 min-w-0 flex-col pt-[max(3.5rem,calc(env(safe-area-inset-top)+2.75rem))]", SHELL_TOP)}>
        <div className={cn("flex min-h-0 min-w-0 flex-1 flex-col", className)}>{children}</div>
      </section>
    )
  return (
    <section aria-label={title} className="flex h-full min-h-0 min-w-0 flex-col">
      <div
        className={cn(
          "min-h-0 flex-1 overflow-y-auto overscroll-contain pb-10 pt-[max(4.5rem,calc(env(safe-area-inset-top)+3.75rem))] lg:pb-16",
          flush ? "px-0" : "ps-[26px] pe-6 lg:ps-0 lg:pe-16",
          "flex flex-col",
          SHELL_TOP,
        )}
      >
        {crumbs ? (
          <Suspense fallback={<div className="mb-4 h-5" aria-hidden />}>{crumbs}</Suspense>
        ) : aside ? (
          <div className="mb-4 flex items-center gap-3 [&>a]:mb-0">
            <Suspense fallback={<div className="h-5" aria-hidden />}>
              <BackButton />
            </Suspense>
            {aside}
          </div>
        ) : (
          <Suspense fallback={<div className="mb-4 h-5" aria-hidden />}>
            <BackButton />
          </Suspense>
        )}
        <div className={cn("flex min-w-0 max-w-4xl flex-col gap-10", className)}>{children}</div>
      </div>
    </section>
  )
}

/** A quiet label over a body: the menu's section pattern. */
export function Section({
  title,
  action,
  className,
  children,
}: {
  title?: React.ReactNode
  action?: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  return (
    <section className={cn("flex min-w-0 flex-col gap-3", className)}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3">
          {title && <h2 className="text-sm text-muted-foreground">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  )
}
