// mail — class strings the pieces share.
import { cn } from "@/lib/utils"

export const pill = (on: boolean) =>
  cn("min-h-9 rounded-full px-4 text-sm font-medium transition-colors", on ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")

export const field =
  "dark:bg-input/30 border-input w-full rounded-md border bg-transparent px-3 py-2 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] md:text-sm"

/** A folder in the row under the mailbox switcher: text only, the current one in full colour. */
export const folderPill = (on: boolean) => cn("min-h-9 rounded-full px-3 text-sm font-medium transition-colors", on ? "text-foreground" : "text-muted-foreground hover:text-foreground")

// ---- the sizes the real panes and their skeletons share (change here, both follow) ----

/** The three columns. */
export const COL = { side: "lg:w-58", list: "lg:w-[380px]" } as const

/** Frosted bar: list header, reader toolbar, pane top bars. Content scrolls under it. */
export const glass = "bg-background/60 supports-[backdrop-filter]:bg-background/50 border-border/60 border-b backdrop-blur-xl backdrop-saturate-150"

/** A toolbar: py-2 around a size-8 button + 1px hairline. */
export const BAR = {
  h: "h-[49px]",
  cls: "flex shrink-0 items-center gap-0.5 px-3 py-2",
} as const

/** The list header: padding and gap, as the skeleton repeats them. */
export const LIST_HEAD = "flex shrink-0 flex-col gap-2 px-3 py-2.5"

/** A conversation row: list padding, row padding, the unread dot slot, the 20px text lines (sender, subject, two of preview). */
export const ROW = {
  list: "px-2 py-1",
  item: "border-border/50 border-b last:border-0",
  button: "flex w-full min-w-0 items-start gap-1.5 rounded-xl px-2 py-2.5",
  dot: "mt-1.5 size-2 shrink-0 rounded-full",
  col: "flex min-w-0 flex-1 flex-col gap-0.5",
  line: "flex h-5 items-center",
} as const

/** A mailbox-pane row (folder or office). */
export const SIDE_ROW = "flex min-h-8 items-center gap-2 rounded-lg px-2 py-1 text-sm"

/** The open message: padding, avatar, header gap. */
export const READER = {
  pad: "px-5 py-4",
  gap: "gap-3",
  avatar: "size-10",
} as const
