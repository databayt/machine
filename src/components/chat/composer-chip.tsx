"use client"

// chat — the one removable chip above the box: a draft attached for "Change with Kun". While it is there the next message is about it.
import { XIcon } from "lucide-react"

export function ComposerChip({ label, onRemove, removeLabel, isAr }: { label: string; onRemove: () => void; removeLabel: string; isAr: boolean }) {
  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex px-2 pb-1 pt-1">
      <span className="flex max-w-64 items-center gap-1.5 rounded-xl bg-muted/60 py-1 ps-2.5 pe-1 text-xs">
        <span className="truncate" dir="auto">
          {label}
        </span>
        <button type="button" onClick={onRemove} aria-label={`${removeLabel}: ${label}`} className="flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground">
          <XIcon className="size-3.5" aria-hidden />
        </button>
      </span>
    </div>
  )
}
