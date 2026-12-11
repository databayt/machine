"use client"

import type { Locale } from "@/components/local/config"

import type { UpdateInfo, UpdateStatus } from "./actions"

const link = "text-sm font-medium text-primary rounded-full px-2.5 py-1 transition-colors hover:bg-background disabled:opacity-50"
const badge = "inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium"
const main = "inline-flex h-9 items-center rounded-full bg-foreground px-4 text-sm font-medium text-background disabled:opacity-50"

/** The four states the card can be in; a saved failure outranks a plain "available". */
export type UpdateState = "staged" | "failed" | "available" | "current"

export function updateState(update: UpdateInfo | null, status: UpdateStatus | null): UpdateState {
  if (update?.staged) return "staged"
  if (status?.lastError) return "failed"
  return update ? "available" : "current"
}

/** The "Kun app" card: which version this is, whether it is up to date, and why an update failed. */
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
  const label = {
    staged: t("Ready — restart", "جاهز — أعد التشغيل"),
    failed: t("Try again", "حاول مجددًا"),
    available: t("Install and restart", "ثبّت وأعد التشغيل"),
    current: t("Install and restart", "ثبّت وأعد التشغيل"),
  }[state]
  return (
    <div className="space-y-2 rounded-2xl bg-background p-4 text-sm">
      <p className="text-xs text-muted-foreground">{t("Updates the app itself", "يحدّث التطبيق نفسه")}</p>
      <div className="flex flex-wrap items-center gap-2">
        <span>{t("Version", "الإصدار")} <span dir="ltr" className="font-medium">{version ?? "…"}</span></span>
        {state === "current" && <span className={`${badge} bg-muted text-muted-foreground`}>{t("Up to date", "محدَّث")}</span>}
        {state === "available" && <span className={`${badge} bg-primary/10 text-primary`}><span dir="ltr">{update?.version}</span>&nbsp;{t("available", "متاح")}</span>}
        {state === "staged" && <span className={`${badge} bg-primary/10 text-primary`}><span dir="ltr">{update?.version}</span>&nbsp;{t("ready", "جاهز")}</span>}
        {state === "failed" && <span className={`${badge} bg-destructive/10 text-destructive`}>{t("Update failed", "فشل التحديث")}</span>}
      </div>
      <p className="text-xs text-muted-foreground">
        {at ? <>{t("Last checked", "آخر فحص")} <span dir="ltr">{at.toLocaleTimeString(lang)}</span></> : t("Checking…", "جارٍ الفحص…")}
      </p>
      {state === "staged" && <p className="text-xs text-muted-foreground">{t("Already downloaded. It takes effect the next time you open Kun, or restart now.", "تم التنزيل. يسري عند فتح كن في المرة القادمة، أو أعد التشغيل الآن.")}</p>}
      {state !== "current" && update?.notes && <p className="whitespace-pre-wrap text-xs text-muted-foreground">{update.notes}</p>}
      {state === "failed" && message && <p className="text-sm text-destructive">{message}</p>}
      {error && <p className="text-sm text-destructive">{error}</p>}
      {failure && <p className="text-sm text-destructive">{failure}</p>}
      <button className={main} disabled={state === "current" || installing} onClick={onInstall}>
        {installing ? t("Installing…", "جارٍ التثبيت…") : label}
      </button>
      <div>
        <button className={link} onClick={onCheck}>{t("Check for updates", "ابحث عن تحديثات")}</button>
      </div>
    </div>
  )
}
