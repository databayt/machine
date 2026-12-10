"use client"

// social — Post: what a post is going to be, as the pictures kun's Social page uses: the platforms (the brands' own coloured marks,
// nothing else; one that is not wired is grey and cannot be picked; the brand is the repo's, never shown here) and the nine post types as feed cards in a drag-scroll strip.
// The picks are the gear's own choices (`brand`, `channel`, `format`) and go with the next request typed in the chat. No text box.
import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"

import type { SettingGroup } from "../gear/pure"
import { copy } from "./config"
import { PlatformIcon } from "./platform-icon"
import { POST_TYPE_META, PostShape } from "./post-shape"
import { channelOf, markOf, productOf } from "./pure"
import type { Social } from "./use-social"
import { useDragScroll } from "./use-drag-scroll"

export type PostPicks = { groups: SettingGroup[]; picks: Record<string, string>; choose: (g: SettingGroup, value: string) => void }

export function PostView({ s, isAr, picks }: { s: Social; isAr: boolean; picks: PostPicks }) {
  const t = tr(isAr)
  const l = (x: { en: string; ar: string }) => (isAr ? x.ar : x.en)
  const { ref, dragging } = useDragScroll()
  const group = (key: string) => picks.groups.find((g) => g.key === key)
  const channel = group("channel")
  const format = group("format")
  const brandId = picks.picks.brand ?? ""
  const brandProduct = productOf(s.config, brandId)
  const mark = markOf(brandProduct)
  if (!channel && !format) return <p className="text-muted-foreground text-sm">{t(copy.askInChat)}</p>

  return (
    <div className="flex flex-col gap-4 px-2 py-1.5">
      {channel ? (
        <section className="flex flex-col gap-1.5" aria-label={t(copy.platforms)}>
          <div className="flex flex-wrap items-center gap-3">
            {channel.options.map((o) => {
              const c = channelOf(s.config, o.value)
              const wired = !!c?.wired && (!brandId || !brandProduct || c.products.includes(brandProduct.id))
              const on = picks.picks.channel === o.value
              const name = wired ? l(o.label) : `${l(o.label)}, ${t(copy.notConnected)}`
              // Only the brand's own mark: no label, no tile, no ring. The picked one is full and a little larger with a dot under it.
              return (
                <button key={o.value} type="button" disabled={!wired} aria-pressed={on} aria-label={name} title={name} onClick={() => picks.choose(channel, o.value)} className={cn("flex flex-col items-center gap-1 transition duration-150 motion-reduce:transition-none", wired ? "cursor-pointer" : "cursor-not-allowed opacity-30 grayscale", wired && !on ? "opacity-60 hover:opacity-100" : null)}>
                  <PlatformIcon id={o.value} color className={cn("size-7 text-foreground transition-transform duration-150 motion-reduce:transition-none", on ? "scale-110" : null)} />
                  <span aria-hidden className={cn("size-1 rounded-full", on ? "bg-foreground" : "bg-transparent")} />
                </button>
              )
            })}
          </div>
        </section>
      ) : null}
      {format ? (
        <section className="flex flex-col gap-1.5" aria-label={t(copy.postTypes)}>
          <p className="text-muted-foreground text-xs">{t(copy.postTypes)}</p>
          <div ref={ref} className={cn("no-scrollbar flex gap-2 overflow-x-auto overscroll-x-contain p-1.5", dragging ? "cursor-grabbing snap-none" : "cursor-grab snap-x snap-mandatory")}>
            {format.options.map((o) => {
              const meta = POST_TYPE_META[o.value]
              const on = picks.picks.format === o.value
              // A type this app has no card for is still a choice: it falls back to a plain chip.
              if (!meta) {
                return (
                  <button key={o.value} type="button" aria-pressed={on} onClick={() => picks.choose(format, o.value)} className={cn("shrink-0 self-start rounded-full px-3 py-1 text-sm", on ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground")}>
                    {l(o.label)}
                  </button>
                )
              }
              return (
                <button key={o.value} type="button" aria-pressed={on} aria-label={l(o.label)} title={l(o.label)} onMouseDown={(e) => e.preventDefault()} onClick={() => picks.choose(format, o.value)} className={cn("w-40 shrink-0 snap-start rounded-lg transition-opacity", dragging ? "pointer-events-none" : "cursor-pointer", on ? "opacity-100" : "opacity-90 hover:opacity-100")}>
                  <PostShape meta={meta} avatar={mark.src} invert={mark.invert} pageName={mark.name || (brandId ? l(productOf(s.config, brandId)?.label ?? { en: brandId, ar: brandId }) : null)} selected={on} label={l(o.label)} />
                </button>
              )
            })}
          </div>
        </section>
      ) : null}
      <p className="text-muted-foreground/70 text-xs">{t(copy.askInChat)}</p>
    </div>
  )
}
