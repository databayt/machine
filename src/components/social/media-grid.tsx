"use client"

// social — the brand's media library as a grid: one component for the Media tab (a click previews) and for the post dialog
// (a click adds or removes). The caller says what a click does and which pieces are chosen.
import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"

import { ErrorLine, Muted } from "../support/parts"
import { socialMedia } from "./actions"
import { copy } from "./config"
import { Thumb } from "./parts"
import { isVideoUrl } from "./pure"
import type { BrandMedia } from "./types"
import { useLoad } from "./use-social"

export function MediaGrid({ product, chosen, onPick, isAr, className }: { product: string; chosen?: string[]; onPick: (m: BrandMedia) => void; isAr: boolean; className?: string }) {
  const t = tr(isAr)
  const media = useLoad<BrandMedia[]>(() => socialMedia(product), [], !!product, product)
  return (
    <div className="flex flex-col gap-2">
      <ErrorLine error={media.error} />
      {media.loaded && !media.error && media.data.length === 0 ? <Muted>{t(copy.noMedia)}</Muted> : null}
      <ul className={cn("grid grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] gap-2 p-1", className)}>
        {media.data.map((m) => {
          const on = chosen?.includes(m.url) ?? false
          return (
            <li key={m.id}>
              <button
                type="button"
                title={m.title}
                aria-pressed={chosen ? on : undefined}
                onClick={() => onPick(m)}
                onMouseEnter={(e) => void e.currentTarget.querySelector("video")?.play().catch(() => undefined)}
                onMouseLeave={(e) => e.currentTarget.querySelector("video")?.pause()}
                className={cn("bg-muted relative block aspect-square w-full cursor-pointer overflow-hidden rounded-xl ring-2 transition", on ? "ring-foreground" : "ring-transparent hover:ring-foreground/30")}
              >
                <Thumb url={m.url} title={m.title} />
                {isVideoUrl(m.url) ? <span className="bg-background/80 absolute start-1 top-1 rounded px-1 text-[10px]">▶</span> : null}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
