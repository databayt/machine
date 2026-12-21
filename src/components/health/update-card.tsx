"use client"

import type { Locale } from "@/components/local/config"

import type { UpdateInfo, UpdateStatus } from "./actions"
import { updateState } from "./state-pure"

const link = "text-sm font-medium text-primary rounded-full px-2.5 py-1 transition-colors hover:bg-background disabled:opacity-50"
const badge = "inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium"
const main = "inline-flex h-9 items-center rounded-full bg-foreground px-4 text-sm font-medium text-background disabled:opacity-50"

/**
 * The "Kun app" card: which version this is, and that it keeps itself up to date. Nothing here needs a press; a button shows only
 * when an update failed, and a quiet link lets someone who does not want to wait restart now.
 */
export function UpdateCard({
  lang, update, status, checked, error, installing, failure, onInstall, onCheck,
}: {
  lang: Locale
  update: UpdateInfo | null
  status: UpdateStatus | null
  checked: Date | null
  error: string | null
  installing: boolean
  failure: string | null
  onInstall: () => void
  onCheck: () => void
}) {
  const isAr = lang === "ar"
  const t = (en: string, ar: string) => (isAr ? ar : en)
  const state = updateState(update, status)
  const version = status?.current ?? update?.current
  const at = checked ?? (status?.checkedAt ? new Date(status.checkedAt * 1000) : null)
  const message = status?.lastError?.message
  return (
    <div className="space-y-2 rounded-2xl bg-background p-4 text-sm">
      <p className="text-xs text-muted-foreground">{t("Keeps itself up to date", "يُبقي نفسه محدّثًا")}</p>
      <div className="flex flex-wrap items-center gap-2">
        <span>{t("Version", "الإصدار")} <span dir="ltr" className="font-medium">{version ?? "…"}</span></span>
        {state === "current" && <span className={`${badge} bg-muted text-muted-foreground`}>{t("Up to date", "محدَّث")}</span>}
        {state === "waiting" && <span className={`${badge} bg-muted text-muted-foreground`}><span dir="ltr">{update?.version}</span>&nbsp;{update?.staged ? t("ready", "جاهز") : t("on its way", "في الطريق")}</span>}
        {state === "failed" && <span className={`${badge} bg-destructive/10 text-destructive`}>{t("Update failed", "فشل التحديث")}</span>}
      </div>
      <p className="text-xs text-muted-foreground">
        {at ? <>{t("Last checked", "آخر فحص")} <span dir="ltr">{at.toLocaleTimeString(lang)}</span></> : t("Checking…", "جارٍ الفحص…")}
      </p>
      {state === "waiting" && <p className="text-xs text-muted-foreground">{t("It installs by itself when you step away, and Kun comes back to the same page.", "يُثبَّت وحده عندما تبتعد، ويعود كن إلى الصفحة نفسها.")}</p>}
      {state !== "current" && update?.notes && <p className="whitespace-pre-wrap text-xs text-muted-foreground">{update.notes}</p>}
      {state === "failed" && message && <p className="text-sm text-destructive">{message}</p>}
      {error && <p className="text-sm text-destructive">{error}</p>}
      {failure && <p className="text-sm text-destructive">{failure}</p>}
      {state === "failed" && (
        <button className={main} disabled={installing} onClick={onInstall}>
          {installing ? t("Installing…", "جارٍ التثبيت…") : t("Try again", "حاول مجددًا")}
        </button>
      )}
      <div className="flex flex-wrap gap-2">
        <button className={link} onClick={onCheck}>{t("Check for updates", "ابحث عن تحديثات")}</button>
        {update?.staged && <button className={link} disabled={installing} onClick={onInstall}>{t("Restart now", "أعد التشغيل الآن")}</button>}
      </div>
    </div>
  )
}
