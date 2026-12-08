"use client"

// social — Media: the brand's library for the product chosen here, with previews. Attaching to a waiting post is done in the post
// dialog ("Add media"), which reuses the same grid. Nothing here is a composer.
import { useState } from "react"

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { tr } from "@/components/chat/config"

import { copy } from "./config"
import { MediaGrid } from "./media-grid"
import { ProductSelect } from "./parts"
import { PostMedia } from "./post-media"
import type { BrandMedia } from "./types"
import type { Social } from "./use-social"

export function MediaView({ s, isAr }: { s: Social; isAr: boolean }) {
  const t = tr(isAr)
  const [chosen, setChosen] = useState("")
  const product = chosen || s.config?.products[0]?.id || ""
  const [preview, setPreview] = useState<BrandMedia | null>(null)
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <ProductSelect products={s.config?.products ?? []} value={product} onChange={setChosen} isAr={isAr} label={t(copy.product)} />
      </div>
      <MediaGrid product={product} onPick={setPreview} isAr={isAr} />
      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent onEscapeKeyDown={(e) => e.stopPropagation()} className="sm:max-w-2xl">
          <DialogTitle className="sr-only">{preview?.title}</DialogTitle>
          <DialogDescription className="sr-only">{preview?.title}</DialogDescription>
          {preview ? <PostMedia urls={[preview.url]} natural className="rounded-xl" /> : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}
