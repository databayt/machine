"use client"

import { useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"

import type { Locale } from "@/components/local/config"
import { tr } from "../chat/config"
import { getProfile } from "../profile/actions"
import { useInMachine } from "../shell/content"
import { CardGrid, NavCard } from "../shell/cards"
import { settingsChildren, stageCounts } from "../shell/nav"
import { PageShell } from "../shell/page"
import { useReadiness } from "../readiness/use-readiness"
import SettingsContent from "./content"

/** `/settings/` — the four entries as one-line cards (General, Model, Agents, Health with its done/total); `?view=general` — General (read in the client, static export). */
export default function SettingsRoute({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const inApp = useInMachine()
  const view = useSearchParams().get("view")
  const [engine, setEngine] = useState(false)
  const r = useReadiness(lang === "ar")

  useEffect(() => {
    if (!inApp) return
    getProfile()
      .then((p) => setEngine(!p || p.access.engine))
      .catch(() => setEngine(false))
  }, [inApp])

  if (view === "general") return <SettingsContent lang={lang} />
  if (inApp === null) return null
  const all = Object.values(stageCounts(r.steps)).reduce((a, c) => ({ done: a.done + c.done, total: a.total + c.total }), { done: 0, total: 0 })
  return (
    <PageShell title={t({ en: "Settings", ar: "الإعدادات" })}>
      <CardGrid>
        {settingsChildren(inApp, engine).map((c) => (
          <NavCard key={c.id} href={c.href(lang)} name={t(c.label)} state={c.id === "health" && all.total > 0 ? `${all.done}/${all.total}` : undefined} />
        ))}
      </CardGrid>
    </PageShell>
  )
}
