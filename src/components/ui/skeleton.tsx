import { cn } from "@/lib/utils"

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden
      className={cn("animate-shimmer from-foreground/10 via-foreground/5 to-foreground/10 rounded-md bg-gradient-to-r bg-[length:200%_100%]", className)}
      {...props}
    />
  )
}

export { Skeleton }
