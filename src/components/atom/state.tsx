// What a screen says when it has no rows to show: a muted line, or what went wrong.
import { cn } from "@/lib/utils"

export function Muted({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("text-muted-foreground text-sm", className)}>{children}</p>
}

export function ErrorLine({ error }: { error: string | null }) {
  return error ? (
    <p dir="auto" className="text-destructive line-clamp-3 text-xs">
      {error}
    </p>
  ) : null
}
