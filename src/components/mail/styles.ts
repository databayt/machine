// mail — class strings the pieces share.
import { cn } from "@/lib/utils"

export const pill = (on: boolean) =>
  cn(
    "min-h-9 rounded-full px-4 text-sm font-medium transition-colors",
    on ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
  )

export const field =
  "dark:bg-input/30 border-input w-full rounded-md border bg-transparent px-3 py-2 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] md:text-sm"

/** A folder in the row under the mailbox switcher: text only, the current one in full colour. */
export const folderPill = (on: boolean) =>
  cn("min-h-9 rounded-full px-3 text-sm font-medium transition-colors", on ? "text-foreground" : "text-muted-foreground hover:text-foreground")
