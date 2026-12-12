"use client"

import { useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"

import type { Locale } from "@/components/local/config"
import { tr } from "../chat/config"
import { getProfile } from "../profile/actions"
import { useInMachine } from "../shell/content"
import { CardGrid, NavCard } from "../shell/cards"
import { settingsChildren } from "../shell/nav"
import { PageShell } from "../shell/page"
import Memory from "../memory/content"
import MailSettings from "./mail/content"
import SettingsContent from "./content"
import SettingsLoading from "./loading"
import Overview from "../setup/overview"

/** `/settings/` — in the app, Settings with Setup inside it (setup/overview); outside, the cards; `?view=memory` — the one memory; `?view=general` — the general form (read in the client, static export). */
export default function SettingsRoute({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const inApp = useInMachine()
  const view = useSearchParams().get("view")
  const [engine, setEngine] = useState(false)

  useEffect(() => {
    if (!inApp) return
    getProfile()
      .then((p) => setEngine(!p || p.access.engine))
      .catch(() => setEngine(false))
  }, [inApp])

  if (view === "memory") return <Memory lang={lang} />
  if (view === "mail") return <MailSettings lang={lang} />
  if (view === "general") return <SettingsContent lang={lang} />
  if (inApp === null) return <SettingsLoading />
  // In the app Settings holds Setup: the readiness card, the doctor, then the cards.
  if (inApp) return <Overview lang={lang} />
  return (
    <PageShell title={t({ en: "Settings", ar: "الإعدادات" })}>
      <CardGrid>
        {settingsChildren(inApp, engine).map((c) => (
          <NavCard key={c.id} href={c.href(lang)} name={t(c.label)} hint={t(c.hint)} />
        ))}
      </CardGrid>
    </PageShell>
  )
}
