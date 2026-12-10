// composer — the glass the floating groups share (the top pill, the format bar).
import { cn } from "@/lib/utils"

export const glass = "bg-background/60 supports-[backdrop-filter]:bg-background/60 border-border/60 rounded-full border shadow-sm backdrop-blur-xl"

export const tool = (on = false) =>
  cn(
    "text-foreground/80 hover:bg-foreground/10 inline-flex size-8 shrink-0 items-center justify-center rounded-full transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-40 [&_svg]:size-4",
    on && "bg-foreground/15 text-foreground",
  )
