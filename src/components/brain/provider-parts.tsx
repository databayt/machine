"use client"

// brain — the small pieces the Providers list and a provider's own screen share: the button and field classes,
// the status word and dot, the back button and the tier chip.
import { ArrowLeft } from "lucide-react"

import type { Copy } from "../chat/config"
import { providersCopy as c } from "./config"
import type { ProviderRow } from "./types"

export const pill = "text-sm font-medium rounded-full px-3 py-1.5 transition-colors disabled:opacity-50"
export const field = "bg-muted h-10 min-w-0 flex-1 rounded-full px-4 text-sm outline-none"

export type T = (c: Copy) => string

export function word<K extends string>(table: Record<K, Copy>, key: string, t: T): string {
  return key in table ? t(table[key as K]) : key
}

export const dot = (status: string) =>
  status === "connected" || status === "direct-ok"
    ? "bg-emerald-500"
    : status === "exhausted"
      ? "bg-amber-500"
      : status === "error" || status === "direct-down"
        ? "bg-destructive"
        : "bg-muted-foreground/40"

export function BackButton({ t, onClick }: { t: T; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={t(c.back)} className="bg-muted hover:bg-muted/70 flex size-9 items-center justify-center self-start rounded-full transition-colors">
      <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />
    </button>
  )
}

export function Tier({ row, t }: { row: ProviderRow; t: T }) {
  return <span className="bg-muted text-muted-foreground shrink-0 rounded-full px-2 py-0.5 text-xs">{word(c.tier, row.tier, t)}</span>
}
