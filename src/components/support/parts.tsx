"use client"

// support — small pieces the views share: a muted line, a tone dot, one action with its busy and error state.
import { createContext, useContext, useState } from "react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

import type { Copy } from "../chat/config"

export type T = (c: Copy) => string

/** The Copy of a known key, else the key itself (a stage or lane kun adds later still shows). */
export function word(map: Record<string, Copy>, key: string, t: T): string {
  const c = map[key]
  return c ? t(c) : key
}

export function Muted({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("text-muted-foreground text-sm", className)}>{children}</p>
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

const dot = { ok: "bg-emerald-500", fail: "bg-red-500", run: "bg-amber-500", none: "bg-muted-foreground/40" }
export function Dot({ tone }: { tone: keyof typeof dot }) {
  return <span aria-hidden className={cn("inline-block size-2 shrink-0 rounded-full", dot[tone])} />
}

/** A button that runs an async action, locks while it runs and shows the failure under it. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async <R,>(f: () => Promise<R>): Promise<R | undefined> => {
    setBusy(true)
    setError(null)
    try {
      return await f()
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e))
      return undefined
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}

export function ErrorLine({ error }: { error: string | null }) {
  return error ? (
    <p dir="auto" className="text-destructive line-clamp-3 text-xs">
      {error}
    </p>
  ) : null
}

export function Pill({ children, onClick, disabled, variant = "outline" }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; variant?: "default" | "outline" | "ghost" }) {
  return (
    <Button type="button" size="sm" variant={variant} className="rounded-full" disabled={disabled} onClick={onClick}>
      {children}
    </Button>
  )
}
