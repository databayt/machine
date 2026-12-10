"use client"

// support — the knowledge sub's Guides tab: the help-center support guides, each with its languages and whether it has a video.
// Bare rows. Read from the hogwarts folder on this computer; none there is a plain line.
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { supportGuides } from "./actions"
import { helpCopy } from "./config-help"
import { copy } from "./config"
import { Dot, Muted, RowList } from "./parts"
import { useHelp } from "./use-help"

export function GuidesView({ lang }: { lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const { inApp, value, error } = useHelp(supportGuides)
  if (!inApp) return null
  if (!value) return <Muted>{t(error ? copy.failed : copy.loading)}</Muted>
  if (value.length === 0) return <Muted>{t(helpCopy.noGuides)}</Muted>
  return (
    <div dir={isAr ? "rtl" : "ltr"}>
      <RowList>
        {value.map((g) => (
          <li key={g.slug} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
            <span dir="auto" className="min-w-0 flex-1 truncate text-sm">
              {(isAr ? g.titleAr : g.titleEn) || g.slug}
            </span>
            <span dir="ltr" className="text-muted-foreground text-xs">
              {g.slug} · {g.langs.join(" ")}
            </span>
            <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs">
              <Dot tone={g.videos.length > 0 ? "ok" : "none"} />
              {t(g.videos.length > 0 ? helpCopy.withVideo : helpCopy.noVideo)}
            </span>
          </li>
        ))}
      </RowList>
    </div>
  )
}
