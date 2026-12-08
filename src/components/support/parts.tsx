"use client"

// support — small pieces the views share: a muted line, a tone dot, one action with its busy and error state.
import { createContext, useContext } from "react"

import { cn } from "@/lib/utils"
import { StatusDot } from "@/components/atom/status"
import { Button } from "@/components/ui/button"

import type { Copy } from "../chat/config"

// Shared with every screen now; the views here still import them from this file.
export { ErrorLine, Muted } from "@/components/atom/state"
export { useAction } from "@/lib/use-action"

export type T = (c: Copy) => string

/** The Copy of a known key, else the key itself (a stage or lane kun adds later still shows). */
export function word(map: Record<string, Copy>, key: string, t: T): string {
  const c = map[key]
  return c ? t(c) : key
}

/** True inside the settings panel's tabs: the views draw flat rows (the Sales look), not grey cards in columns. The Support page never sets it. */
const FlatContext = createContext(false)
export const FlatProvider = FlatContext.Provider
export const useFlat = () => useContext(FlatContext)

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  const flat = useFlat()
  return <div className={cn(flat ? "flex min-w-0 flex-col gap-1.5 py-2.5" : "bg-background flex min-w-0 flex-col gap-3 rounded-2xl p-4", className)}>{children}</div>
}

/** A list of rows: flat and divided in the panel, the given grid on the page. */
export function RowList({ children, grid = "grid grid-cols-1 gap-3 md:grid-cols-2" }: { children: React.ReactNode; grid?: string }) {
  const flat = useFlat()
  return <ul className={flat ? "divide-foreground/10 flex flex-col divide-y" : grid}>{children}</ul>
}

/** One label and its value in a case's grid. */
export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-muted-foreground text-xs">{label}</span>
      <span className="truncate text-sm">{children}</span>
    </div>
  )
}

const TONE = { ok: "green", fail: "red", run: "amber", none: "gray" } as const
export function Dot({ tone }: { tone: keyof typeof TONE }) {
  return <StatusDot tone={TONE[tone]} />
}

export function Pill({ children, onClick, disabled, variant = "outline" }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; variant?: "default" | "outline" | "ghost" }) {
  return (
    <Button type="button" size="sm" variant={variant} className="rounded-full" disabled={disabled} onClick={onClick}>
      {children}
    </Button>
  )
}
