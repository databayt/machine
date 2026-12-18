"use client"

import { useEffect, useState } from "react"

import type { Locale } from "@/components/local/config"
import { PageShell } from "../shell/page"
import { OpenInMachine, useInMachine } from "../shell/content"
import { loadSettings } from "./actions"
import { DepartmentSection } from "./department"
import { TargetPicker } from "../chat/composer-target"
import { SettingsForm } from "./form"
import { SettingsFormSkeleton } from "./loading"
import { LanguageToggle } from "./language"
import { FrontRow } from "../front/row"
import { VoiceIdSection } from "./voice-id"
import { VoiceWordsSection } from "./voice-words"
import ServerSection from "../server/content"
import type { Settings } from "./types"

/** Who you are and which department you work in. The agent, auto tasks and tools moved to Agents & tools. */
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

  if (inApp === null)
    return (
      <PageShell title={isAr ? "الإعدادات" : "Settings"}>
        <LanguageToggle lang={lang} />
        <SettingsFormSkeleton />
      </PageShell>
    )

  return (
    <PageShell title={isAr ? "الإعدادات" : "Settings"}>
      <LanguageToggle lang={lang} />
      {!inApp ? (
        <OpenInMachine lang={lang} />
      ) : (
        <>
          {error && <p className="text-destructive text-sm">{error}</p>}
          {state && <SettingsForm isAr={isAr} initial={state} />}
          {/* Where the home chat sends: kept out of the chat box (bare screens), chosen here. */}
          <section className="flex items-center justify-between gap-4">
            <h2 className="text-sm font-medium">{isAr ? "أرسل إلى" : "Send to"}</h2>
            <TargetPicker isAr={isAr} />
          </section>
          <FrontRow isAr={isAr} />
          <VoiceIdSection isAr={isAr} />
          <VoiceWordsSection isAr={isAr} />
          <DepartmentSection lang={lang} />
          <ServerSection isAr={isAr} />
        </>
      )}
    </PageShell>
  )
}
