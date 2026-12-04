"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { CheckIcon, Loader2, MoreHorizontal, PlayIcon, SearchIcon, TerminalIcon, XIcon, type LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import type { Locale } from "@/components/local/config"
import { PageShell, Section } from "../shell/page"
import { OpenInMachine, useInMachine } from "../shell/content"
import { useWorkingContext } from "../chat/context"
import { ask, stop } from "../chat/actions"
import { deptIcon } from "../chat/department-select"
import { FolderIcon } from "../catalog/icons"
import { hoverAction, iconButton } from "../plugins/card"
import { DEPARTMENTS } from "../plugins/registry"
import { listCliSessions, listSessions, removeSession } from "./actions"
import { cliHref, terminalOnly } from "./cli-pure"
import { groupSessions, type DayGroup } from "./group"
import { filterSessions, isFailure, relativeTime, RESUME_PROMPT, runQueue } from "./resume-pure"
import type { CliSession, Session } from "./types"

const COPY = {
  title: { en: "Sessions", ar: "الجلسات" },
  empty: { en: "No sessions yet. Start one from the home screen.", ar: "لا جلسات بعد. ابدأ واحدة من الشاشة الرئيسية." },
  untitled: { en: "New chat", ar: "محادثة جديدة" },
  remove: { en: "Delete", ar: "حذف" },
  sure: { en: "Delete this session?", ar: "حذف هذه الجلسة؟" },
  yes: { en: "Delete", ar: "احذف" },
  no: { en: "Keep", ar: "أبقِ" },
  terminal: { en: "From the terminal", ar: "من الطرفية" },
  resume: { en: "Resume", ar: "استئناف" },
  more: { en: "More", ar: "المزيد" },
  search: { en: "Search sessions", ar: "ابحث في الجلسات" },
  noMatch: { en: "No session matches.", ar: "لا جلسة مطابقة." },
  resumeAll: { en: "Resume all", ar: "استئناف الكل" },
  resumeAsk: { en: "Resume {n} sessions in the background?", ar: "استئناف {n} جلسات في الخلفية؟" },
  cancel: { en: "Cancel", ar: "إلغاء" },
  stopAll: { en: "Stop", ar: "إيقاف" },
  running: { en: "Running", ar: "قيد التشغيل" },
  queued: { en: "Waiting", ar: "في الانتظار" },
  done: { en: "Done", ar: "تم" },
  failed: { en: "Failed", ar: "فشل" },
  groups: {
    today: { en: "Today", ar: "اليوم" },
    yesterday: { en: "Yesterday", ar: "أمس" },
    week: { en: "Previous 7 days", ar: "آخر ٧ أيام" },
    older: { en: "Older", ar: "أقدم" },
  } satisfies Record<DayGroup, { en: string; ar: string }>,
}

type Copy = { en: string; ar: string }
type RunState = { state: "queued" | "running" | "done" | "failed"; error?: string }

const CONCURRENCY = 2
const pill = "rounded-full px-3 py-1 text-sm font-medium"
const quiet = "text-muted-foreground hover:text-foreground rounded-full px-2 py-1 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring"

/** The 40px tile: a lucide mark, with the repo's folder at its bottom-end corner when there is one. */
function Tile({ icon: Icon, repo }: { icon: LucideIcon; repo?: string | null }) {
  return (
    <span className="bg-muted text-foreground relative flex size-10 shrink-0 items-center justify-center rounded-xl">
      <Icon className="size-5" aria-hidden />
      {repo && (
        <span className="ring-background bg-background absolute -bottom-1 -end-1 flex size-[18px] items-center justify-center overflow-hidden rounded ring-2">
          <FolderIcon className="size-[18px] sm:size-[18px]" />
        </span>
      )}
    </span>
  )
}

/** One session as a registry row (after MachineCard): tile, the link layer, then the actions above it. */
function Row({
  icon, repo, title, href, meta, chip, actions, status,
}: {
  icon: LucideIcon
  repo?: string | null
  title: string
  href: string
  meta: React.ReactNode
  chip?: string
  actions?: React.ReactNode
  /** Replaces the actions while a resume-all run reports on this row. */
  status?: React.ReactNode
}) {
  return (
    <li className="group hover:bg-muted/50 relative flex min-w-0 items-center gap-4 px-4 py-3.5 transition-colors">
      <Tile icon={icon} repo={repo} />
      <Link
        href={href}
        className="flex min-w-0 flex-1 flex-col gap-0.5 outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
      >
        <span dir="auto" className="truncate font-medium">{title}</span>
        <span className="text-muted-foreground flex min-w-0 items-center gap-2 truncate text-sm">
          <span className="truncate">{meta}</span>
          {chip && <bdi dir="ltr" className="bg-muted text-muted-foreground shrink-0 rounded-full px-2 py-0.5 text-xs">{chip}</bdi>}
        </span>
      </Link>
      {status ?? actions}
    </li>
  )
}

const Panel = ({ children }: { children: React.ReactNode }) => (
  <ul className="bg-background divide-border/60 divide-y overflow-hidden rounded-2xl">{children}</ul>
)

/** Every chat on this machine, by day, as one registry panel per day: open one, resume it, or delete it. */
export default function SessionsContent({ lang }: { lang: Locale }): React.JSX.Element | null {
  const isAr = lang === "ar"
  const t = (k: Copy) => (isAr ? k.ar : k.en)
  const inApp = useInMachine()
  const [sessions, setSessions] = useState<Session[] | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const { repo } = useWorkingContext(inApp === true)
  const [cli, setCli] = useState<CliSession[]>([])
  const [query, setQuery] = useState("")
  const [menu, setMenu] = useState<string | null>(null)
  // Resume all: which day group asks to confirm, which one runs, each row's state and the live job ids.
  const [askAll, setAskAll] = useState<DayGroup | null>(null)
  const [runGroup, setRunGroup] = useState<DayGroup | null>(null)
  const [runs, setRuns] = useState<Record<string, RunState>>({})
  const jobs = useRef(new Map<string, string>())
  const cancelled = useRef(false)

  useEffect(() => {
    if (inApp) void listSessions().then(setSessions).catch(() => setSessions([]))
  }, [inApp])

  // The terminal's own sessions in this repo's clone: listed only when a chat here would run in code mode.
  useEffect(() => {
    if (!inApp || !repo) return
    let live = true
    void listCliSessions(repo)
      .then((rows) => live && setCli(rows))
      .catch(() => live && setCli([]))
    return () => {
      live = false
    }
  }, [inApp, repo])

  const total = (sessions?.length ?? 0) + cli.length
  const shown = useMemo(() => filterSessions(sessions ?? [], query), [sessions, query])
  const cliOnly = useMemo(() => filterSessions(terminalOnly(cli, sessions ?? []), query), [cli, sessions, query])
  const groups = useMemo(() => groupSessions(shown), [shown])
  const deptTitle = (name: string) => {
    const d = DEPARTMENTS.find((x) => x.name === name)
    return d ? t(d.title) : name
  }

  if (inApp === null) return null
  if (!inApp)
    return (
      <PageShell title={t(COPY.title)}>
        <OpenInMachine lang={lang} />
      </PageShell>
    )

  const remove = async (id: string) => {
    await removeSession(id).catch(() => {})
    setSessions((all) => (all ?? []).filter((s) => s.id !== id))
    setConfirm(null)
  }

  const setRun = (id: string, r: RunState | null) =>
    setRuns((all) => {
      const { [id]: _, ...rest } = all
      return r ? { ...rest, [id]: r } : rest
    })

  const resumeAll = async (group: DayGroup, rows: Session[]) => {
    setAskAll(null)
    setRunGroup(group)
    cancelled.current = false
    setRuns((all) => ({ ...all, ...Object.fromEntries(rows.map((s) => [s.id, { state: "queued" } as RunState])) }))
    const left = await runQueue(
      rows,
      CONCURRENCY,
      async (s) => {
        const jobId = crypto.randomUUID()
        jobs.current.set(s.id, jobId)
        setRun(s.id, { state: "running" })
        let failure: string | null = null
        try {
          await ask(
            RESUME_PROMPT,
            { jobId, session: s.id, driver: s.driver, repo: s.repo, department: s.department, title: s.title, taskId: s.task ?? null },
            (e) => {
              if (isFailure(e) && !failure) failure = e.kind === "error" ? e.message : e.kind === "done" ? e.result || "failed" : "failed"
            },
          )
        } catch (err) {
          failure = failure ?? (err instanceof Error ? err.message : String(err))
        }
        jobs.current.delete(s.id)
        setRun(s.id, cancelled.current && failure ? null : failure ? { state: "failed", error: failure } : { state: "done" })
      },
      () => cancelled.current,
    )
    for (const s of left) setRun(s.id, null)
    setRunGroup(null)
    void listSessions().then(setSessions).catch(() => {})
  }

  const stopAll = () => {
    cancelled.current = true
    for (const jobId of jobs.current.values()) void stop(jobId).catch(() => {})
  }

  const status = (id: string): React.ReactNode => {
    const r = runs[id]
    if (!r) return undefined
    const label = t(COPY[r.state === "queued" ? "queued" : r.state === "running" ? "running" : r.state === "done" ? "done" : "failed"])
    return (
      <span role="status" title={r.error ?? label} aria-label={label} className="relative z-10 flex size-8 shrink-0 items-center justify-center">
        {r.state === "running" && <Loader2 className="text-muted-foreground size-4 animate-spin" aria-hidden />}
        {r.state === "queued" && <span aria-hidden className="bg-muted-foreground/40 size-2 rounded-full" />}
        {r.state === "done" && <CheckIcon className="size-4 text-emerald-600" aria-hidden />}
        {r.state === "failed" && <XIcon className="text-destructive size-4" aria-hidden />}
      </span>
    )
  }

  const actions = (s: Session, href: string, name: string) => {
    if (confirm === s.id)
      return (
        <span className="relative z-10 flex shrink-0 items-center gap-2">
          <span className="text-sm">{t(COPY.sure)}</span>
          <button type="button" onClick={() => void remove(s.id)} className={cn(pill, "bg-destructive text-background")}>{t(COPY.yes)}</button>
          <button type="button" onClick={() => setConfirm(null)} className={cn(pill, "bg-muted")}>{t(COPY.no)}</button>
        </span>
      )
    return (
      <span className="relative z-10 flex shrink-0 items-center gap-1">
        <Link href={href} aria-label={`${t(COPY.resume)}: ${name}`} title={t(COPY.resume)} className={cn(iconButton, hoverAction)}>
          <PlayIcon className="size-4 rtl:rotate-180" aria-hidden />
        </Link>
        <Popover open={menu === s.id} onOpenChange={(o) => setMenu(o ? s.id : null)}>
          <PopoverTrigger asChild>
            <button type="button" aria-label={`${t(COPY.more)}: ${name}`} className={cn(iconButton, hoverAction, menu === s.id && "opacity-100")}>
              <MoreHorizontal className="size-4" aria-hidden />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-40 rounded-xl p-1">
            <button
              type="button"
              onClick={() => {
                setMenu(null)
                setConfirm(s.id)
              }}
              aria-label={`${t(COPY.remove)}: ${name}`}
              className="hover:bg-muted text-destructive flex w-full items-center rounded-md px-2 py-1.5 text-start text-sm transition-colors"
            >
              {t(COPY.remove)}
            </button>
          </PopoverContent>
        </Popover>
      </span>
    )
  }

  const now = Date.now() / 1000
  const busy = runGroup !== null

  const groupAction = (group: DayGroup, rows: Session[]) => {
    if (runGroup === group)
      return (
        <button type="button" onClick={stopAll} className={quiet}>{t(COPY.stopAll)}</button>
      )
    if (askAll === group)
      return (
        <span className="flex items-center gap-2">
          <span className="text-sm">{t(COPY.resumeAsk).replace("{n}", String(rows.length))}</span>
          <button type="button" onClick={() => void resumeAll(group, rows)} className={cn(pill, "bg-foreground text-background")}>{t(COPY.resume)}</button>
          <button type="button" onClick={() => setAskAll(null)} className={cn(pill, "bg-muted")}>{t(COPY.cancel)}</button>
        </span>
      )
    return (
      <button type="button" disabled={busy} onClick={() => setAskAll(group)} className={cn(quiet, "disabled:opacity-40")}>{t(COPY.resumeAll)}</button>
    )
  }

  return (
    <PageShell title={t(COPY.title)}>
      {sessions?.length === 0 && cli.length === 0 && <p className="text-muted-foreground">{t(COPY.empty)}</p>}
      {total > 5 && (
        <label className="bg-background flex items-center gap-2 rounded-2xl px-4 py-2.5">
          <SearchIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(COPY.search)}
            aria-label={t(COPY.search)}
            className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
        </label>
      )}
      {sessions === null && (
        <Panel>
          {[0, 1, 2].map((i) => (
            <li key={i} aria-hidden className="flex items-center gap-4 px-4 py-3.5">
              <span className="bg-muted size-10 shrink-0 animate-pulse rounded-xl" />
              <span className="flex flex-1 flex-col gap-2">
                <span className="bg-muted h-4 w-1/2 animate-pulse rounded" />
                <span className="bg-muted h-3 w-1/3 animate-pulse rounded" />
              </span>
            </li>
          ))}
        </Panel>
      )}
      {query && total > 0 && groups.length === 0 && cliOnly.length === 0 && <p className="text-muted-foreground">{t(COPY.noMatch)}</p>}
      {groups.map(({ group, rows }) => (
        <Section key={group} title={t(COPY.groups[group])} action={groupAction(group, rows)}>
          <Panel>
            {rows.map((s) => {
              const name = s.title || t(COPY.untitled)
              const href = `/${lang}/?s=${encodeURIComponent(s.id)}`
              return (
                <Row
                  key={s.id}
                  icon={deptIcon(s.department)}
                  repo={s.repo}
                  title={name}
                  href={href}
                  chip={s.task ?? undefined}
                  meta={
                    <>
                      {deptTitle(s.department)}
                      {s.repo && <> · <bdi dir="ltr">{s.repo}</bdi></>} · {relativeTime(s.updated_at, now, isAr)}
                    </>
                  }
                  actions={actions(s, href, name)}
                  status={status(s.id)}
                />
              )
            })}
          </Panel>
        </Section>
      ))}
      {cliOnly.length > 0 && (
        <Section title={t(COPY.terminal)}>
          <Panel>
            {cliOnly.map((s) => {
              const name = s.title || t(COPY.untitled)
              const href = cliHref(lang, s)
              return (
                <Row
                  key={s.id}
                  icon={TerminalIcon}
                  repo={repo}
                  title={name}
                  href={href}
                  meta={
                    <>
                      {repo && <><bdi dir="ltr">{repo}</bdi> · </>}
                      {relativeTime(s.updatedAt, now, isAr)}
                    </>
                  }
                  actions={
                    <Link href={href} aria-label={`${t(COPY.resume)}: ${name}`} title={t(COPY.resume)} className={cn(iconButton, hoverAction)}>
                      <PlayIcon className="size-4 rtl:rotate-180" aria-hidden />
                    </Link>
                  }
                />
              )
            })}
          </Panel>
        </Section>
      )}
    </PageShell>
  )
}
