"use client"

// social — one view of Marketing's social pipeline inside the home page gear (a tab whose source is `social-<view>`). Bare: no
// title, no page; the gear's tab row is the navigation. A tab hands work to the next one (a slot to Draft, a draft to Publish)
// through `onView`, which the gear turns into a tab switch; the shared form and composer live in use-social.
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { ErrorLine, Muted, Pill } from "../support/parts"
import { CalendarView } from "./calendar"
import { copy } from "./config"
import { DraftView } from "./draft"
import { MeasureView } from "./measure"
import { MediaView } from "./media"
import { PublishView } from "./publish"
import type { SocialView } from "./pure"
import { useSocial } from "./use-social"

export function SocialPanel({ view, lang, onView }: { view: SocialView; lang: Locale; onView?: (v: SocialView) => void }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const s = useSocial()
  const go = onView ?? (() => undefined)

  if (!s.inApp) return null
  if (s.configError) {
    return (
      <div className="flex flex-col items-start gap-2">
        <ErrorLine error={s.configError} />
        <Pill onClick={s.retryConfig}>{t(copy.retry)}</Pill>
      </div>
    )
  }
  if (!s.config) return <Muted>{t(copy.loading)}</Muted>
  if (s.config.products.length === 0) return <Muted>{t(copy.noProducts)}</Muted>

  if (view === "calendar") return <CalendarView s={s} isAr={isAr} onView={go} />
  if (view === "draft") return <DraftView s={s} isAr={isAr} onView={go} />
  if (view === "media") return <MediaView s={s} isAr={isAr} />
  if (view === "publish") return <PublishView s={s} isAr={isAr} />
  return <MeasureView s={s} isAr={isAr} />
}
