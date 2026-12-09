"use client"

import { useEffect, useRef } from "react"

import { cn } from "@/lib/utils"

/** One full-width row button of a list (the Sales lists' way); the active row scrolls into view inside its own tab, never the page. */
export function ListButton({
  active,
  disabled,
  onClick,
  className,
  children,
}: {
  active?: boolean
  disabled?: boolean
  onClick: () => void
  className?: string
  children: React.ReactNode
}) {
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const el = ref.current
    const box = el?.closest<HTMLElement>("[role=tabpanel]")
    if (!active || !el || !box) return
    const a = el.getBoundingClientRect()
    const b = box.getBoundingClientRect()
    if (a.top < b.top) box.scrollTop += a.top - b.top
    else if (a.bottom > b.bottom) box.scrollTop += a.bottom - b.bottom
  }, [active])
  return (
    <button
      ref={ref}
      type="button"
      aria-pressed={active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex w-full min-w-0 text-start transition-colors duration-150 hover:bg-foreground/[0.04]",
        disabled && "pointer-events-none opacity-40",
        className,
      )}
    >
      {children}
    </button>
  )
}
