"use client"

// messages — the mail layout's outline, drawn from the same size constants as the real panes (styles.ts): the mailbox column, the
// list (header and rows), the reader (toolbar, header, text). The rows wait 150 ms before they show, so a fast load never flashes
// a skeleton; the three-pane geometry itself is always there. Also the route's fallback, so the page never opens blank.
import { useEffect, useState } from "react"

import { cn } from "@/lib/utils"
import { Skeleton } from "@/components/ui/skeleton"

import { PageShell } from "../shell/page"
import { BAR, COL, glass, LIST_HEAD, READER, ROW, SIDE_ROW } from "./styles"

/** Renders its children only once `ms` have passed (a load that ends sooner never shows them). */
export function Delayed({ ms = 150, children }: { ms?: number; children: React.ReactNode }) {
  const [on, setOn] = useState(false)
  useEffect(() => {
    const id = setTimeout(() => setOn(true), ms)
    return () => clearTimeout(id)
  }, [ms])
  return on ? <>{children}</> : null
}

/** One 20px text line with a bar of `w` inside: the height of a real `text-sm` line. */
const Line = ({ w, className }: { w: string; className?: string }) => (
  <span className={cn(ROW.line, className)} aria-hidden>
    <Skeleton className={cn("h-3", w)} />
  </span>
)

const SENDER = ["w-28", "w-36", "w-24", "w-32", "w-20", "w-40", "w-28"]
const SUBJECT = ["w-3/4", "w-2/3", "w-4/5", "w-1/2", "w-3/5", "w-2/3", "w-3/4"]
const PREVIEW = ["w-11/12", "w-5/6", "w-full", "w-4/5", "w-10/12", "w-full", "w-5/6"]

/** One conversation row: dot slot, sender and date, subject, two preview lines. */
function RowSkeleton({ i }: { i: number }) {
  return (
    <li className={ROW.item} aria-hidden>
      <div className={cn(ROW.button)}>
        <span className={cn(ROW.dot)} />
        <span className={ROW.col}>
          <span className={cn(ROW.line, "gap-2")}>
            <Skeleton className={cn("h-3.5", SENDER[i % SENDER.length])} />
            <span className="flex-1" />
            <Skeleton className="h-3 w-9" />
          </span>
          <Line w={SUBJECT[i % SUBJECT.length]!} />
          <Line w={PREVIEW[i % PREVIEW.length]!} />
          <Line w={i % 2 ? "w-1/3" : "w-3/5"} />
        </span>
      </div>
    </li>
  )
}

/** The rows of the list pane alone: what the list shows until its first answer. */
export function MailListSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <Delayed>
      <ul className={ROW.list} aria-hidden>
        {Array.from({ length: rows }, (_, i) => (
          <RowSkeleton key={i} i={i} />
        ))}
      </ul>
    </Delayed>
  )
}

/** The list's header: the sidebar button, title and count, the search field below `2xl`, the two pills. */
export function MailListHeaderSkeleton() {
  return (
    <header className={cn(LIST_HEAD, glass)} aria-hidden>
      <div className="flex items-center gap-1">
        <Skeleton className="size-8 shrink-0 rounded-md" />
        <div className="flex min-w-0 flex-1 flex-col gap-1 px-1">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-3 w-36" />
        </div>
        <Skeleton className="size-8 shrink-0 rounded-md" />
      </div>
      <Skeleton className="h-8 w-full rounded-md 2xl:hidden" />
      <div className="-mx-1 flex items-center gap-1">
        <Skeleton className="h-8 w-20 rounded-md" />
        <Skeleton className="h-8 w-24 rounded-md" />
      </div>
    </header>
  )
}

/** A mailbox-pane row: icon and label. */
const SideRow = ({ w }: { w: string }) => (
  <div className={SIDE_ROW} aria-hidden>
    <Skeleton className="size-4 shrink-0 rounded" />
    <Skeleton className={cn("h-3", w)} />
  </div>
)

/** The mailbox column: six folders, then the office. */
export function MailboxesSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <nav className="flex shrink-0 flex-col gap-0.5 p-2">
        {["w-14", "w-16", "w-12", "w-16", "w-12", "w-16"].map((w, i) => (
          <SideRow key={i} w={w} />
        ))}
      </nav>
      <section className="border-border/60 flex shrink-0 flex-col gap-0.5 border-t p-2">
        <div className="px-2 pt-3 pb-1">
          <Skeleton className="h-3 w-12" />
        </div>
        {["w-16", "w-20", "w-12", "w-20"].map((w, i) => (
          <SideRow key={i} w={w} />
        ))}
      </section>
    </div>
  )
}

/** The reader's toolbar, as high as the real one. */
export function ToolbarSkeleton() {
  return (
    <div className={cn(BAR.cls, BAR.h, glass, "box-border")} aria-hidden>
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="mx-0.5 size-5 shrink-0 rounded" />
      ))}
    </div>
  )
}

/** The reading pane's outline: avatar, sender, subject, To line, date at the end, then the text. */
export function MailReaderSkeleton() {
  return (
    <Delayed>
      <div className={cn("flex min-h-0 flex-1 flex-col", READER.pad, READER.gap)} aria-hidden>
        <div className={cn("flex items-start", READER.gap)}>
          <Skeleton className={cn("shrink-0 rounded-full", READER.avatar)} />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex h-6 items-center">
              <Skeleton className="h-4 w-36" />
            </span>
            <span className="flex h-5 items-center">
              <Skeleton className="h-3.5 w-2/3" />
            </span>
            <span className="flex h-4 items-center">
              <Skeleton className="h-3 w-1/2" />
            </span>
          </div>
          <Skeleton className="h-3 w-28 shrink-0" />
        </div>
        <div className="flex flex-col gap-2">
          {Array.from({ length: 9 }, (_, i) => (
            <Skeleton key={i} className={cn("h-3", i === 8 ? "w-1/2" : i % 3 === 1 ? "w-11/12" : "w-full")} />
          ))}
        </div>
      </div>
    </Delayed>
  )
}

export default function MailLoading() {
  return (
    <PageShell fill title="Messages">
      <div className="border-border/60 flex min-h-0 flex-1 overflow-hidden lg:border-t">
        <aside className={cn("bg-muted/40 border-border/60 hidden min-h-0 w-full shrink-0 flex-col border-e", COL.side, "lg:flex")}>
          <MailboxesSkeleton />
        </aside>
        <section className={cn("border-border/60 flex min-h-0 w-full shrink-0 flex-col border-e", COL.list)}>
          <MailListHeaderSkeleton />
          <MailListSkeleton />
        </section>
        <section className="hidden min-h-0 min-w-0 flex-1 flex-col lg:flex">
          <ToolbarSkeleton />
        </section>
      </div>
    </PageShell>
  )
}
