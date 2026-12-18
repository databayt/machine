"use client"

// gear/failed-view — what the panel shows when the department's menu did not load: the reason, what to do, and Retry.
import { Button } from "@/components/ui/button"
import type { Locale } from "@/components/local/config"
import { copy, tr } from "../chat/config"
import { failureOf } from "./failed"

export function GearFailed({ reason, lang, busy, onRetry }: { reason: string; lang: Locale; busy: boolean; onRetry: () => void }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const f = failureOf(reason)
  return (
    <div role="alert" dir={isAr ? "rtl" : "ltr"} className="mx-1 mt-2 flex flex-col items-start gap-2 px-1.75 pb-2 font-sans text-sm">
      <p>{t(f.title)}{f.hint ? <span className="text-muted-foreground"> {t(f.hint)}</span> : null}</p>
      <p dir="ltr" className="max-w-full text-xs break-words text-muted-foreground">{f.detail}</p>
      <Button type="button" size="sm" variant="outline" className="rounded-full" disabled={busy} onClick={onRetry}>
        {t(copy.retry)}
      </Button>
    </div>
  )
}
