// One dot for a state, the same colours on every screen.
import { cn } from "@/lib/utils"

const TONE = {
  green: "bg-emerald-500",
  amber: "bg-amber-500",
  red: "bg-red-500",
  blue: "bg-sky-500",
  gray: "bg-muted-foreground/40",
}

export type StatusTone = keyof typeof TONE

export function StatusDot({ tone, className }: { tone: StatusTone; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-2 shrink-0 rounded-full", TONE[tone], className)} />
}
