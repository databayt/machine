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
export const COL = { side: "lg:w-50", list: "lg:w-80" } as const

/** The bar on top of a white pane: list header, reader toolbar, pane top bars. White, so the panes read as one sheet. */
export const glass = "bg-background border-border/60 border-b"

/** A toolbar: py-2 around a size-8 button + 1px hairline. */
export const BAR = {
  h: "h-[49px]",
  cls: "flex shrink-0 items-center gap-0.5 px-3 py-2",
} as const

/** The list header: no top padding, so its first row lines up with the reader's toolbar; the pills below. */
export const LIST_HEAD = "flex shrink-0 flex-col gap-1.5 px-3 pb-2"

/** The list header's first row: the toolbar's own height (BAR), its icons on the toolbar's centre line. */
export const LIST_TOP = "flex h-12 shrink-0 items-center gap-1"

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
