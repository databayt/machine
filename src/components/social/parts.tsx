"use client"

// social — small pieces the five views share: a figure kept left to right, a chip, the product select, a media tile.
import { cn } from "@/lib/utils"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"

import { isVideoUrl, labelOf } from "./pure"
import type { Product } from "./types"

/** A figure or an id inside Arabic text keeps its left-to-right order. */
export function Num({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span dir="ltr" className={cn("tabular-nums", className)}>
      {children}
    </span>
  )
}

/** A date or a time of day: shaped by its own script (Arabic reads right to left, with its digits where the language puts them), never forced left to right. */
export function Stamp({ children, className }: { children: React.ReactNode; className?: string }) {
  return <bdi className={cn("tabular-nums", className)}>{children}</bdi>
}

const tones = { muted: "bg-muted text-muted-foreground", ok: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400", run: "bg-amber-500/15 text-amber-700 dark:text-amber-400", fail: "bg-red-500/15 text-red-700 dark:text-red-400" }

export function Chip({ children, tone = "muted" }: { children: React.ReactNode; tone?: keyof typeof tones }) {
  return <span className={cn("inline-flex w-fit shrink-0 items-center rounded-full px-2 py-0.5 text-xs", tones[tone])}>{children}</span>
}

export function ProductSelect({ products, value, onChange, isAr, label }: { products: Product[]; value: string; onChange: (id: string) => void; isAr: boolean; label: string }) {
  return (
    <NativeSelect size="sm" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {products.map((p) => (
        <NativeSelectOption key={p.id} value={p.id}>
          {labelOf(products, p.id, isAr)}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  )
}

/** One media item as a small square: the picture, or a muted, silent first frame of a video. */
export function Thumb({ url, title, className }: { url: string; title?: string; className?: string }) {
  const cls = cn("size-full object-cover", className)
  return isVideoUrl(url) ? <video src={url} muted playsInline preload="metadata" className={cls} aria-label={title} /> : <img src={url} alt={title ?? ""} loading="lazy" className={cls} />
}
