"use client"

import { useCallback, useEffect, useState } from "react"
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { Locale } from "@/components/local/config"

import type { HealthReport } from "../network/types"
import { PageShell, Section } from "../shell/page"
import { OpenInMachine, useInMachine } from "../shell/content"
import { HealthSkeleton } from "./loading"
import { updateInstall, updateRestart } from "./actions"
import { UpdateCard } from "./update-card"
import { useUpdateCheck } from "./use-check"

export { useUpdateCheck }

const link = "text-sm font-medium text-primary rounded-full px-2.5 py-1 transition-colors hover:bg-background disabled:opacity-50"

/** The Health & updates tab: this app's version, the health pass, and the self-update. */
export default function HealthContent({ lang }: { lang: Locale }) {
  const isAr = lang === "ar"
  const t = (en: string, ar: string) => (isAr ? ar : en)
  const inApp = useInMachine()
  const { update, checked, error, status, check } = useUpdateCheck()
  const [report, setReport] = useState<HealthReport | null>(null)
  const [installing, setInstalling] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (inApp) invoke<HealthReport | null>("plugin:network|health").then(setReport).catch(() => null)
  }, [inApp])

  async function runCheck() {
    setBusy(true)
    try {
      setReport(await invoke<HealthReport>("plugin:network|check_now"))
    } catch (e) {
      setFailure(String(e))
    } finally {
      setBusy(false)
    }
  }

  async function install() {
    setInstalling(true)
    setFailure(null)
    try {
      await (update?.staged ? updateRestart() : updateInstall())
    } catch (e) {
      setFailure(String(e))
      setInstalling(false)
      void check() // pulls the saved failure into the card
    }
  }

  if (inApp === null)
    return (
      <PageShell title={t("Health & updates", "الصحة والتحديثات")}>
        <HealthSkeleton />
      </PageShell>
    )
  if (!inApp)
    return (
      <PageShell title={t("Health & updates", "الصحة والتحديثات")}>
        <OpenInMachine lang={lang} />
      </PageShell>
    )

  return (
    <PageShell title={t("Health & updates", "الصحة والتحديثات")}>
      <Section title={t("Kun app", "تطبيق كن")}>
        <UpdateCard lang={lang} update={update} status={status} checked={checked} error={error} installing={installing} failure={failure} onInstall={install} onCheck={check} />
      </Section>

      <Section
        title={t("Health", "الصحة")}
        action={<button className={link} disabled={busy} onClick={runCheck}>{busy ? "…" : t("Check now", "افحص الآن")}</button>}
      >
      <div className="rounded-2xl bg-background p-4">
        {report ? (
          <ul className="divide-y divide-border text-sm">
            {report.items.map((i) => (
              <li key={i.key} className="flex items-start gap-3 py-2">
                <span className={i.level === "yellow" ? "text-amber-600" : i.ok ? "text-emerald-600" : "text-destructive"} aria-hidden>{i.level === "yellow" ? "•" : i.ok ? "✓" : "✗"}</span>
                <span className="min-w-0"><span className="font-medium" dir="ltr">{i.key}</span> <span className="text-xs text-muted-foreground" dir="ltr">{i.detail}</span></span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{t("No health pass has finished yet.", "لم ينتهِ أي فحص صحة بعد.")}</p>
        )}
      </div>
      </Section>
    </PageShell>
  )
}
