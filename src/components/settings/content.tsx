"use client"

import { useEffect, useState } from "react"

import type { Locale } from "@/components/local/config"
import { PageShell } from "../shell/page"
import { OpenInMachine, useInMachine } from "../shell/content"
import { loadSettings } from "./actions"
import { DepartmentSection } from "./department"
import { SettingsForm } from "./form"
import { LanguageToggle } from "./language"
import ServerSection from "../server/content"
import { ConfigSections } from "../config/content"
import { AccountsSection } from "./accounts"
import type { Settings } from "./types"

/** General: language, who you are, your department, where you are signed in, and what Config held (notify line, personal keys, team secrets). */
export default function SettingsContent({ lang }: { lang: Locale }) {
  const isAr = lang === "ar"
  const inApp = useInMachine()
  const [state, setState] = useState<Settings | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!inApp) return
    loadSettings()
      .then((settings) => {
        if (settings) setState(settings)
      })
      .catch((e) => setError(String(e)))
  }, [inApp])

  if (inApp === null) return null

  return (
    <PageShell title={isAr ? "عام" : "General"}>
      <LanguageToggle lang={lang} />
      {!inApp ? (
        <OpenInMachine lang={lang} />
      ) : (
        <>
          {error && <p className="text-destructive text-sm">{error}</p>}
          {state && <SettingsForm isAr={isAr} initial={state} />}
          <DepartmentSection lang={lang} />
          <AccountsSection lang={lang} />
          <ServerSection isAr={isAr} />
          <ConfigSections isAr={isAr} />
        </>
      )}
    </PageShell>
  )
}
