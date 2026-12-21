"use client"

// gear/bundled-line — under a panel that was drawn from the app's own copy of the settings (kun did not answer): one quiet line, the reason as its hover text, and Retry.
import { Button } from "@/components/ui/button"
import type { Locale } from "@/components/local/config"
import { copy, tr } from "../chat/config"

const words = { en: "Shown from the app's own copy", ar: "معروض من نسخة التطبيق نفسه" }

export function BundledLine({ reason, lang, busy, onRetry }: { reason: string; lang: Locale; busy: boolean; onRetry: () => void }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  return (
    <div dir={isAr ? "rtl" : "ltr"} title={reason || undefined} className="text-muted-foreground mx-1 flex items-center gap-2 px-1.75 pb-2 font-sans text-xs">
      <span>{t(words)}</span>
      <Button type="button" size="sm" variant="ghost" className="h-6 rounded-full px-2 text-xs" disabled={busy} onClick={onRetry}>
        {t(copy.retry)}
      </Button>
    </div>
  )
}
