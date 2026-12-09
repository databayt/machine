"use client"

// report — where the form lives: the bottom sheet on a narrow screen, and the trigger that opens it.
import * as React from "react"
import { Bug } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"

import type { ReportDict } from "./dictionary"
import { useVisualViewportFrame } from "./use-media"

export function MobileSheet({
  open,
  onOpenChange,
  dir,
  t,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  dir: "ltr" | "rtl"
  t: ReportDict
  children: React.ReactNode
}) {
  const frame = useVisualViewportFrame(open)
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        dir={dir}
        data-report-ignore=""
        className="h-[calc(100dvh-2.5rem)] gap-0 rounded-t-3xl border-0 p-0"
        // Pinned to what is visible: iOS scrolls the layout viewport when the
        // keyboard opens, so a sheet anchored to its bottom lost its first line (#415).
        style={
          frame
            ? { top: frame.top + 40, bottom: "auto", height: frame.height - 40 }
            : undefined
        }
      >
        <div className="flex h-full min-h-0 flex-col">
          <div className="shrink-0 px-5 pt-5 pe-14 text-start">
            <SheetTitle className="text-base font-semibold">{t.title}</SheetTitle>
            <SheetDescription className="text-muted-foreground mt-1 text-sm">
              {t.description}
            </SheetDescription>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {children}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}

export function ReportTrigger({
  variant,
  label,
  ariaLabel,
  onClick,
  className,
  iconClassName,
}: {
  variant: "text" | "icon" | "button" | "none"
  label: string
  ariaLabel: string
  onClick: () => void
  className?: string
  iconClassName?: string
}) {
  if (variant === "none") return null
  if (variant === "icon") {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel}
        className={cn(
          "hover:bg-accent inline-flex size-9 items-center justify-center rounded-md",
          className
        )}
      >
        <Bug className={cn("size-4", iconClassName)} aria-hidden />
      </button>
    )
  }
  if (variant === "button") {
    return (
      <Button type="button" variant="outline" onClick={onClick} className={className}>
        <Bug aria-hidden />
        {label}
      </Button>
    )
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline cursor-pointer font-medium underline underline-offset-4",
        className
      )}
    >
      {label}
    </button>
  )
}
