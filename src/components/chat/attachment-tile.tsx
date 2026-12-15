"use client"

import { useEffect, useState } from "react"
import { XIcon } from "lucide-react"

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import type { TileSource } from "./attach-view-pure"
import { attachPreview } from "./attach-preview"
import { dropCopy } from "./drop-config"

/** The small round remove button on a tile or card's corner: shown on hover and focus, always on touch. */
export function RemoveCorner({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="absolute -end-0.5 -top-0.5 z-10 flex size-4 items-center justify-center rounded-full bg-muted-foreground text-background opacity-0 shadow-sm transition-opacity focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
    >
      <XIcon className="size-3" aria-hidden />
    </button>
  )
}

/** The picture at `side` pixels: the address itself, or the file read by the app. `undefined` while reading. */
function usePicture(source: TileSource, side: number, on = true): string | null | undefined {
  const url = source && "url" in source ? source.url : null
  const path = source && "path" in source ? source.path : null
  const [read, setRead] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    if (!on || !path) return
    let live = true
    void attachPreview(path, side).then((u) => live && setRead(u))
    return () => {
      live = false
    }
  }, [path, side, on])
  return url ?? read
}

/** A picture above the box: a square tile that opens the picture large. */
export function AttachmentTile({ source, full, title, isAr, removeLabel, onRemove, fallback }: {
  source: TileSource
  /** The address to show large, when it is not the tile's own (a library item's thumbnail). */
  full?: string
  title: string
  isAr: boolean
  removeLabel?: string
  /** Without it the tile only opens the picture (a sent message). */
  onRemove?: () => void
  /** Drawn instead when the file cannot be read as a picture. */
  fallback: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const small = usePicture(source, 320)
  const large = usePicture(full ? { url: full } : source, 2048, open)
  if (small === null) return fallback
  return (
    <li className="group relative size-[122px] shrink-0">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={title}
        title={title}
        aria-haspopup="dialog"
        className="relative block size-full overflow-hidden rounded-[14px] bg-muted outline-none after:absolute after:inset-0 after:rounded-[14px] after:ring-1 after:ring-inset after:ring-border hover:after:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring"
      >
        {small && (
          // eslint-disable-next-line @next/next/no-img-element -- a data: URL or CDN url in a static export
          <img src={small} alt="" className="size-full object-cover" />
        )}
      </button>
      {onRemove && <RemoveCorner label={removeLabel ?? title} onClick={onRemove} />}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          aria-describedby={undefined}
          overlayClassName="bg-background/95"
          // The whole window, so the close button sits in its corner and a click beside the picture closes it.
          className="left-0 top-0 flex h-dvh w-screen max-w-none translate-x-0 translate-y-0 items-center justify-center rounded-none border-0 bg-transparent p-14 shadow-none sm:max-w-none"
          onClick={(e) => e.target === e.currentTarget && setOpen(false)}
        >
          <DialogTitle className="sr-only">{title}</DialogTitle>
          {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
          <img src={large ?? small} alt={title} className={cn("max-h-full max-w-full rounded-2xl object-contain shadow-lg", !large && "blur-sm")} />
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={isAr ? dropCopy.close.ar : dropCopy.close.en}
            className="absolute end-4 top-4 flex size-9 items-center justify-center rounded-full border border-border bg-background shadow-sm hover:bg-muted"
          >
            <XIcon className="size-4" aria-hidden />
          </button>
        </DialogContent>
      </Dialog>
    </li>
  )
}
