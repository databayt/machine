"use client"

// gear/fold — one folded line under a tab that opens to something else (a tab held in this one, a lane's switch). Its content loads on the first opening.
import { useState } from "react"
import { ChevronDownIcon } from "lucide-react"

import { cn } from "@/lib/utils"

export function Fold({ label, children, className }: { label: React.ReactNode; children: React.ReactNode; className?: string }) {
  const [opened, setOpened] = useState(false)
  return (
    <details className={cn("group/fold font-sans text-sm", className)} onToggle={(e) => e.currentTarget.open && setOpened(true)}>
      <summary className="text-muted-foreground hover:text-foreground group-open/fold:text-foreground flex w-fit cursor-pointer list-none items-center gap-1.5 py-1 transition-colors [&::-webkit-details-marker]:hidden">
        {label}
        <ChevronDownIcon aria-hidden className="size-3.5 shrink-0 transition-transform group-open/fold:rotate-180" />
      </summary>
      {opened ? <div className="pt-1 pb-2">{children}</div> : null}
    </details>
  )
}
