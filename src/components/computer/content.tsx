"use client"

// computer — Settings > Computer: the switch for computer use (dive), a box to ask, the permissions with a way to
// turn each on, the talk key, the apps Kun may use, the planner and what Kun did lately. Rust decides every state;
// this page draws it and refreshes when a request changes.
import { useCallback, useEffect, useState } from "react"

import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import type { Locale } from "@/components/local/config"
import { useVisibleInterval } from "@/lib/use-visible-interval"

import { tr } from "../chat/config"
import type { DiveStatus } from "../dive/types"
import { OpenInMachine, useInMachine } from "../shell/content"
import { PageShell, Section } from "../shell/page"
import { diveForget, divePlanner, diveSet, diveStatus, onDive } from "./actions"
import { copy } from "./config"
import { Activity, Apps, AskBox, Permissions, Planners } from "./parts"

/** While Kun is on but cannot start yet: the listener comes up a moment after the switch or the permission. */
const WAIT_MS = 2_000

/** `undefined` while the first answer is coming, null when it could not be read. */
type Answer = DiveStatus | null | undefined

export default function ComputerContent({ lang }: { lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const inApp = useInMachine()
  const [status, setStatus] = useState<Answer>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => setStatus(await diveStatus()), [])
  const run = useCallback(async (job: () => Promise<DiveStatus>) => {
    setBusy(true)
    setError(null)
    try {
      setStatus(await job())
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    if (!inApp) return
    void load()
    const off = onDive(() => void load())
    // Permissions change in System Settings: read them again when the person comes back.
    const back = () => void load()
    window.addEventListener("focus", back)
    return () => {
      void off.then((f) => f())
      window.removeEventListener("focus", back)
    }
  }, [inApp, load])

  useVisibleInterval(() => void load(), inApp && status?.on && !status.ready ? WAIT_MS : null)

  const title = t(copy.title)
  if (inApp === null || (inApp && status === undefined))
    return (
      <PageShell title={title}>
        <Skeleton className="h-24 w-full rounded-2xl" />
      </PageShell>
    )
  if (!inApp)
    return (
      <PageShell title={title}>
        <OpenInMachine lang={lang} />
      </PageShell>
    )
  if (!status)
    return (
      <PageShell title={title}>
        <p className="text-muted-foreground text-sm">{t(copy.unavailable)}</p>
      </PageShell>
    )

  return (
    <PageShell title={title}>
      <Section>
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-sm font-medium">{t(copy.use)}</h2>
          <Switch checked={status.on} busy={busy} disabled={!status.available} onCheckedChange={(on) => void run(() => diveSet(on))} aria-label={t(copy.use)} />
        </div>
        <p className="text-muted-foreground text-sm">{t(copy.about)}</p>
        {!status.available && <p className="text-muted-foreground text-sm">{t(copy.later)}</p>}
        {status.on && <p className={status.ready ? "text-muted-foreground text-sm" : "text-destructive text-sm"}>{t(status.ready ? copy.listening : copy.deaf)}</p>}
        {error && <p className="text-destructive text-sm">{error}</p>}
      </Section>
      {status.on && (
        <Section title={t(copy.tryIt)}>
          <AskBox isAr={isAr} ready={status.ready} />
        </Section>
      )}
      <Section title={t(copy.permissions)}>
        <Permissions isAr={isAr} grants={status.grants} />
      </Section>
      <Section title={t(copy.talk)}>
        <p className="text-sm">{t(status.talk_key ? copy.talkFn : copy.talkSoon)}</p>
        {status.talk_key && <p className="text-muted-foreground text-sm">{t(copy.noFn)}</p>}
      </Section>
      <Section title={t(copy.apps)}>
        <Apps isAr={isAr} apps={status.apps} busy={busy} onForget={(app) => void run(() => diveForget(app))} />
      </Section>
      <Section title={t(copy.planner)}>
        <Planners isAr={isAr} chosen={status.planner} offered={status.planners} busy={busy} onChoose={(p) => void run(() => divePlanner(p))} />
      </Section>
      <Section title={t(copy.activity)}>
        <Activity isAr={isAr} log={status.log} />
      </Section>
    </PageShell>
  )
}
