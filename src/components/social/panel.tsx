"use client"

// social — one view of Marketing's social pipeline inside the home page gear (a tab whose source is `social-<view>`). Bare: no
// title, no page; the gear's tab row is the navigation. The Post tab's brand, platform and type are the gear's own choices
// (`picks`), passed in by the gear. The shared store (kun's config, the asks still waiting) lives in use-social.
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { ErrorLine, Muted, Pill } from "../support/parts"
import { AdsView } from "./ads"
import { CalendarView } from "./calendar"
import { copy } from "./config"
import { DraftView } from "./draft"
import { MeasureView } from "./measure"
import { MediaView } from "./media"
import { PostView, type PostPicks } from "./post"
import type { SocialView } from "./pure"
import { QueueView } from "./queue"
import { useSocial } from "./use-social"

export function SocialPanel({ view, lang, picks }: { view: SocialView; lang: Locale; picks?: PostPicks }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const s = useSocial()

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

  if (view === "queue") return <QueueView s={s} isAr={isAr} brand={picks?.picks.brand} />
  if (view === "post") return <PostView s={s} isAr={isAr} picks={picks ?? { groups: [], picks: {}, choose: () => undefined }} />
  if (view === "calendar") return <CalendarView s={s} isAr={isAr} />
  if (view === "draft") return <DraftView s={s} isAr={isAr} />
  if (view === "media") return <MediaView s={s} isAr={isAr} />
  if (view === "ads") return <AdsView s={s} isAr={isAr} />
  return <MeasureView s={s} isAr={isAr} />
}
