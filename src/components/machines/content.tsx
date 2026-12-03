"use client"

import { SearchIcon } from "lucide-react"
import { useSearchParams } from "next/navigation"
import { useEffect, useMemo, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { getProfile } from "../profile/actions"
import { DeptFilter, useDeptFilter } from "../plugins/filters"
import { OpenInMachine } from "../shell/content"
import { PageShell } from "../shell/page"
import { MachineCard, osAndDepartments, RegistryList } from "./card"
import { copy } from "./config"
import { MachineDetail } from "./detail"
import { gb, poolTotals } from "./format"
import { Jobs } from "./jobs"
import { SendDialog } from "./send"
import { SharePanel } from "./share"
import { Unavailable } from "./unavailable"
import { useMachines } from "./use-machines"

/** `/registry/` → the registered machines; `?item=<login>` → one machine. Read in the client (static export). */
export default function Machines({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const filter = useDeptFilter()
  const names = useMemo(() => filter.options.map((o) => o.name), [filter.options])
  const m = useMachines(names)
  const item = useSearchParams().get("item")
  const [sendOpen, setSendOpen] = useState(false)
  const [target, setTarget] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  // Adoption numbers are for the engine profile only (same gate as Settings → Engine).
  const [engine, setEngine] = useState(false)
  useEffect(() => {
    getProfile()
      .then((p) => setEngine(!p || p.access.engine))
      .catch(() => setEngine(false))
  }, [])
  const openSend = (to: string | null) => {
    setTarget(to)
    setSendOpen(true)
  }

  if (m.inApp === null) return null
  if (!m.inApp)
    return (
      <PageShell title={t(copy.title)}>
        <OpenInMachine lang={lang} />
      </PageShell>
    )

  const machines = m.machines ?? []
  const dialog = <SendDialog open={sendOpen} onOpenChange={setSendOpen} t={t} machines={machines} target={target} onSent={() => void m.reloadJobs()} />
  const banner = m.finished.length > 0 && (
    <p role="status" className="bg-background flex items-center justify-between gap-3 rounded-2xl p-3 text-sm">
      <span>{t(copy.jobDone)}</span>
      <button type="button" onClick={m.dismiss} className="text-muted-foreground hover:text-foreground text-xs underline underline-offset-4">{t(copy.close)}</button>
    </p>
  )
  const jobs = <Jobs jobs={m.jobs?.mine ?? []} t={t} onChange={() => void m.reloadJobs()} onSend={() => openSend(null)} />

  if (item) {
    const one = machines.find((x) => x.login === item)
    const self = !!m.me && m.me.login === item
    return (
      <PageShell title={one?.name ?? t(copy.title)}>
        {m.machines === null ? (
          <Unavailable failure={m.failure} t={t} registering={m.registering} error={m.registerError} onRegister={() => void m.register()} onSignIn={() => void m.signIn()} signInOpened={m.signInOpened} />
        ) : one ? (
          <>
            {banner}
            <MachineDetail m={one} lang={lang} t={t} canSend onSend={() => openSend(one.login)} />
            {self && m.settings && <SharePanel share={m.settings.share} donor={m.donor} onSave={m.saveShare} t={t} />}
            {jobs}
          </>
        ) : (
          <div className="bg-background text-muted-foreground w-fit rounded-2xl p-4 text-sm">{t(copy.notFound)}</div>
        )}
        {dialog}
      </PageShell>
    )
  }

  const q = query.trim().toLowerCase()
  const shown = machines
    .filter((x) => filter.value === "all" || x.departments.includes(filter.value) || (m.me?.login === x.login && x.departments.length === 0))
    .filter((x) => !q || `${x.login} ${x.name} ${osAndDepartments(x, t)}`.toLowerCase().includes(q))
  const totals = poolTotals(machines)

  return (
    <PageShell title={t(copy.title)} className="max-w-4xl gap-6">
      {banner}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <label className="bg-background flex h-10 w-full max-w-sm items-center gap-2 rounded-xl px-3 focus-within:ring-2 focus-within:ring-ring">
            <SearchIcon aria-hidden className="text-muted-foreground size-4 shrink-0" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t(copy.search)}
              aria-label={t(copy.search)}
              className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
          </label>
          <DeptFilter lang={lang} options={filter.options} value={filter.value} onChange={filter.set} />
        </div>
        <p className="text-muted-foreground text-sm">
          {[
            `${totals.online} ${t(copy.poolOnline)}`,
            `${totals.sharing} ${t(copy.poolSharing)}`,
            `${gb(totals.ramFree)} ${t(copy.poolRam)}`,
            `${totals.gpus} ${t(copy.poolGpus)}`,
          ].join(" · ")}
        </p>
      </div>
      {m.machines === null ? (
        <Unavailable failure={m.failure} t={t} registering={m.registering} error={m.registerError} onRegister={() => void m.register()} onSignIn={() => void m.signIn()} signInOpened={m.signInOpened} />
      ) : shown.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t(copy.empty)}</p>
      ) : (
        <RegistryList>
          {shown.map((x) => {
            const self = m.me?.login === x.login
            return (
              <MachineCard
                key={x.login}
                m={x}
                lang={lang}
                t={t}
                self={self}
                sharing={self ? (m.settings?.share.enabled ?? false) : !!x.share?.enabled}
                showAdoption={engine}
                onShare={self && m.settings ? (on) => void m.saveShare({ ...m.settings!.share, enabled: on }).catch(() => {}) : undefined}
              />
            )
          })}
        </RegistryList>
      )}
      {jobs}
      {dialog}
    </PageShell>
  )
}
