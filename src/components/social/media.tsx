"use client"

// social — Media: the brand's library for the product chosen here; a click puts a piece in (or takes it out of) the post's media set.
import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"

import { ErrorLine, Muted } from "../support/parts"
import { socialMedia } from "./actions"
import { copy } from "./config"
import { Chip, Num, ProductSelect, Thumb } from "./parts"
import { MAX_MEDIA, isVideoUrl } from "./pure"
import type { BrandMedia } from "./types"
import { useLoad, type Social } from "./use-social"

export function MediaView({ s, isAr }: { s: Social; isAr: boolean }) {
  const t = tr(isAr)
  const product = s.composer.product
  const media = useLoad<BrandMedia[]>(() => socialMedia(product), [], !!product, product)

  const chosen = s.composer.media
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <ProductSelect products={s.config?.products ?? []} value={product} onChange={s.setComposerProduct} isAr={isAr} label={t(copy.product)} />
        <Chip tone={chosen.length >= MAX_MEDIA ? "run" : "muted"}>
          <Num>
            {chosen.length}/{MAX_MEDIA}
          </Num>{" "}
          {t(copy.inPost)}
        </Chip>
      </div>
      <ErrorLine error={media.error} />
      {media.loaded && !media.error && media.data.length === 0 ? <Muted>{t(copy.noMedia)}</Muted> : null}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-2">
        {media.data.map((m) => {
          const on = chosen.includes(m.url)
          const full = !on && chosen.length >= MAX_MEDIA
          return (
            <li key={m.id}>
              <button
                type="button"
                aria-pressed={on}
                disabled={full}
                title={full ? t(copy.maxMedia) : m.title}
                onClick={() => s.toggleMedia(m.url)}
                onMouseEnter={(e) => void e.currentTarget.querySelector("video")?.play().catch(() => undefined)}
                onMouseLeave={(e) => e.currentTarget.querySelector("video")?.pause()}
                className={cn("bg-muted relative block aspect-square w-full cursor-pointer overflow-hidden rounded-xl ring-2 transition disabled:cursor-not-allowed disabled:opacity-40", on ? "ring-foreground" : "ring-transparent hover:ring-foreground/30")}
              >
                <Thumb url={m.url} title={m.title} />
                {isVideoUrl(m.url) ? <span className="bg-background/80 absolute start-1 top-1 rounded px-1 text-[10px]">▶</span> : null}
                {on ? <span className="bg-foreground text-background absolute end-1 top-1 grid size-5 place-items-center rounded-full text-xs">{chosen.indexOf(m.url) + 1}</span> : null}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
