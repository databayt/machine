"use client"

// support — the knowledge sub's Videos tab: the help videos as poster thumbnails; a click opens the mp4 in the system browser
// (the app's own external opener). Under each: its length and the guides that show it.
import { Play } from "lucide-react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { openExternal } from "../brainstorm/actions"
import { supportVideos } from "./actions"
import { helpCopy } from "./config-help"
import { copy } from "./config"
import { clock } from "./help-pure"
import { ErrorLine, Muted, useAction } from "./parts"
import { useHelp } from "./use-help"

export function VideosView({ lang }: { lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const { inApp, value, error } = useHelp(supportVideos)
  const open = useAction()
  if (!inApp) return null
  if (!value) return <Muted>{t(error ? copy.failed : copy.loading)}</Muted>
  if (value.length === 0) return <Muted>{t(helpCopy.noVideos)}</Muted>
  return (
    <div className="flex flex-col gap-2" dir={isAr ? "rtl" : "ltr"}>
      <ErrorLine error={open.error} />
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {value.map((v) => (
          <li key={v.id} className="flex min-w-0 flex-col gap-1.5">
            <button
              type="button"
              aria-label={`${t(helpCopy.play)}: ${isAr ? v.titleAr : v.titleEn}`}
              onClick={() => void open.run(() => openExternal(v.url))}
              className="bg-muted relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-xl"
            >
              {v.poster ? (
                // eslint-disable-next-line @next/next/no-img-element -- a CDN poster in a native window, no image optimizer here
                <img src={v.poster} alt="" loading="lazy" className="size-full object-cover" />
              ) : null}
              <span className="bg-background/80 absolute flex size-9 items-center justify-center rounded-full">
                <Play className="size-4" aria-hidden />
              </span>
              {clock(v.seconds) && (
                <span dir="ltr" className="bg-background/80 absolute bottom-1.5 end-1.5 rounded px-1 text-xs tabular-nums">
                  {clock(v.seconds)}
                </span>
              )}
            </button>
            <span dir="auto" className="truncate text-sm">
              {(isAr ? v.titleAr : v.titleEn) || v.id}
            </span>
            <span dir="ltr" className="text-muted-foreground truncate text-xs">
              {v.guides.length > 0 ? `${t(helpCopy.inGuides)} ${v.guides.join(", ")}` : t(helpCopy.inNoGuide)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
