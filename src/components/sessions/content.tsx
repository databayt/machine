"use client"

import { createElement, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { BoxIcon, CheckIcon, LayoutGridIcon, ListTreeIcon, Loader2, PencilIcon, PlayIcon, SearchIcon, TerminalIcon, Trash2Icon, XIcon, type LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"
import { PageShell, Section } from "../shell/page"
import { OpenInMachine, useInMachine } from "../shell/content"
import { useWorkingContext } from "../chat/context"
import { ask, listBlocks, stop } from "../chat/actions"
import { deptIcon, MenuSelect } from "../chat/department-select"
import { RepoIcon, RepoLogo } from "../chat/repo-logo"
import { iconButton } from "../plugins/card"
import { DEPARTMENTS } from "../plugins/registry"
import { listCliSessions, listSessions, removeSession, renameSession, setSessionContext } from "./actions"
import { MoveToBlock } from "./move"
import { cliHref, terminalOnly } from "./cli-pure"
import type { DayGroup } from "./group"
import {
  allFacets, applyFilters, blockOf, facets, filterSessions, groupBy, isFailure, NO_FILTER, NO_REPO, relativeTime, RESUME_PROMPT,
  runQueue, sanitizeFilter, VIEWS, WHOLE_REPO,
  type BlockNames, type Filter, type Group, type View,
} from "./resume-pure"
import type { CliSession, Session } from "./types"

const UNBLOCKED_KEY = "kun.sessions.unblocked"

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
  rename: { en: "Rename", ar: "إعادة تسمية" },
  view: { en: "Group by", ar: "تجميع حسب" },
  views: {
    block: { en: "Block", ar: "الكتلة" },
    department: { en: "Department", ar: "القسم" },
    day: { en: "Day", ar: "اليوم" },
  } satisfies Record<View, { en: string; ar: string }>,
  noRepo: { en: "No repository", ar: "بلا مستودع" },
  search: { en: "Search sessions", ar: "ابحث في الجلسات" },
  noMatch: { en: "No session matches.", ar: "لا جلسة مطابقة." },
  clear: { en: "Clear", ar: "مسح" },
  department: { en: "Department", ar: "القسم" },
  sub: { en: "Sub-department", ar: "القسم الفرعي" },
  repository: { en: "Repository", ar: "المستودع" },
  block: { en: "Block", ar: "الكتلة" },
  allDepartments: { en: "All departments", ar: "كل الأقسام" },
  allSubs: { en: "All sub-departments", ar: "كل الأقسام الفرعية" },
  allRepos: { en: "All repositories", ar: "كل المستودعات" },
  allBlocks: { en: "All blocks", ar: "كل الكتل" },
  wholeRepo: { en: "Whole repo", ar: "المستودع كله" },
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
const VIEW_KEY = "kun.sessions.view"
const FILTER_KEY = "kun.sessions.filter"

const quiet = "text-muted-foreground hover:text-foreground rounded-full px-2 py-1 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring"

/** The 40px tile: a lucide mark, with the repo's logo at its bottom-end corner when there is one. */
function Tile({ icon: Icon, repo }: { icon: LucideIcon; repo?: string | null }) {
  return (
    <span className="bg-muted text-foreground relative flex size-10 shrink-0 items-center justify-center rounded-xl">
      <Icon className="size-5" aria-hidden />
      {repo && (
        <span className="ring-background bg-background absolute -bottom-1 -end-1 flex size-[18px] items-center justify-center overflow-hidden rounded ring-2">
          <RepoLogo name={repo} className="size-[14px]" />
        </span>
      )}
    </span>
  )
}

/** One session as a registry row (after MachineCard): tile, the link layer, then the actions above it. */
function Row({
  icon, repo, title, href, meta, chip, actions, status, editor,
}: {
  icon: LucideIcon
  repo?: string | null
  title: React.ReactNode
  href: string
  meta: React.ReactNode
  chip?: string
  actions?: React.ReactNode
  /** Replaces the actions while a resume-all run reports on this row. */
  status?: React.ReactNode
  /** The inline rename input: replaces the link layer while the title is being edited. */
  editor?: React.ReactNode
}) {
  return (
    <li className="group hover:bg-muted/50 relative flex min-w-0 items-center gap-4 px-4 py-3.5 transition-colors">
      <Tile icon={icon} repo={repo} />
      {(() => {
        const lines = (
          <>
            {editor ?? <span dir="auto" className="truncate font-medium">{title}</span>}
            <span className="text-muted-foreground flex min-w-0 items-center gap-2 truncate text-sm">
              <span className="truncate">{meta}</span>
              {chip && <bdi dir="ltr" className="bg-muted text-muted-foreground shrink-0 rounded-full px-2 py-0.5 text-xs">{chip}</bdi>}
            </span>
          </>
        )
        return editor ? (
          <div className="relative z-10 flex min-w-0 flex-1 flex-col gap-0.5">{lines}</div>
        ) : (
          <Link
            href={href}
            className="flex min-w-0 flex-1 flex-col gap-0.5 outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
          >
            {lines}
          </Link>
        )
      })()}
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
  const { repo, profile } = useWorkingContext(inApp === true)
  const [cli, setCli] = useState<CliSession[]>([])
  const [query, setQuery] = useState("")
  const [view, setViewState] = useState<View>("block")
  const [filter, setFilter] = useState<Filter>(NO_FILTER)
  // Block names per repo (kun's index), loaded once per repo that appears in the list.
  const [names, setNames] = useState<BlockNames>({})
  // Sessions moved to "Whole repo": their title may still name a block, so inference stays off for them.
  const [unblocked, setUnblocked] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(UNBLOCKED_KEY) ?? "[]") as string[])
    } catch {
      return new Set()
    }
  })
  const blockFor = (s: Session) => (unblocked.has(s.id) ? null : blockOf(s, names))
  // Moved to "Whole repo": an empty block, which the grouping reads as no block rather than guessing one.
  const filed = (rows: Session[]) => rows.map((s) => (unblocked.has(s.id) && !s.block ? { ...s, block: "" } : s))
  const asked = useRef(new Set<string>())
  // The row being renamed, its draft, and whether the edit already ended (Enter / Esc before the blur).
  const [renaming, setRenaming] = useState<{ id: string; draft: string } | null>(null)
  const editDone = useRef(false)
  // Resume all: which group asks to confirm, which one runs, each row's state and the live job ids.
  const [askAll, setAskAll] = useState<string | null>(null)
  const [runGroup, setRunGroup] = useState<string | null>(null)
  const [runs, setRuns] = useState<Record<string, RunState>>({})
  const jobs = useRef(new Map<string, string>())
  const cancelled = useRef(false)

  useEffect(() => {
    try {
      const v = localStorage.getItem(VIEW_KEY)
      if (VIEWS.includes(v as View)) setViewState(v as View)
    } catch {}
  }, [])

  const updateFilter = (f: Filter) => {
    setFilter(f)
    try {
      if (f === NO_FILTER || Object.values(f).every((v) => v === null)) localStorage.removeItem(FILTER_KEY)
      else localStorage.setItem(FILTER_KEY, JSON.stringify(f))
    } catch {}
  }
  const filterOn = Object.values(filter).some((v) => v !== null)

  // The remembered filter comes back on mount; it is checked against the data only once that has loaded.
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(FILTER_KEY) ?? "null") as Partial<Filter> | null
      if (raw && typeof raw === "object") {
        const str = (v: unknown) => (typeof v === "string" && v ? v : null)
        setFilter({ department: str(raw.department), sub: str(raw.sub), repo: str(raw.repo), block: str(raw.block) })
      }
    } catch {}
  }, [])

  const setView = (v: View) => {
    setViewState(v)
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {}
  }

  useEffect(() => {
    if (!inApp || !sessions) return
    for (const r of new Set(sessions.map((s) => s.repo).filter((x): x is string => !!x))) {
      if (asked.current.has(r)) continue
      asked.current.add(r)
      void listBlocks(r)
        .then((list) => setNames((all) => ({ ...all, [r]: list.map((b) => b.name) })))
        .catch(() => setNames((all) => ({ ...all, [r]: [] })))
    }
  }, [inApp, sessions])

  useEffect(() => {
    if (inApp) void listSessions().then(setSessions).catch(() => setSessions([]))
  }, [inApp])

  // Drop a remembered filter value that no session offers: once, and only when the sessions and every repo's block names are in.
  const sanitized = useRef(false)
  useEffect(() => {
    if (sanitized.current || !sessions) return
    const repos = new Set(sessions.map((s) => s.repo).filter((x): x is string => !!x))
    if (![...repos].every((r) => r in names)) return
    sanitized.current = true
    const rows = filed(sessions)
    const next = sanitizeFilter(filter, allFacets(rows, filter, names))
    if (JSON.stringify(next) !== JSON.stringify(filter)) updateFilter(next)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once, when the data is complete
  }, [sessions, names, filter])

  // The terminal's own sessions in the working repo's clone (a chat there would run in code mode). Only that repo:
  // the chat opens in the working repo, so another clone's CLI session could not be resumed from here (machine#77).
  const cliRepo = repo
  useEffect(() => {
    if (!inApp || !cliRepo) return
    let live = true
    void listCliSessions(cliRepo)
      .then((rows) => live && setCli(rows))
      .catch(() => live && setCli([]))
    return () => {
      live = false
    }
  }, [inApp, cliRepo])

  const total = (sessions?.length ?? 0) + cli.length
  const shown = useMemo(() => filterSessions(sessions ?? [], query), [sessions, query])
  // Terminal sessions carry no department, sub or block, and live in the working repo only: other filters leave none.
  const hideCli = filter.department !== null || filter.sub !== null || filter.block !== null || (filter.repo !== null && filter.repo !== repo)
  const cliOnly = useMemo(
    () => (hideCli ? [] : filterSessions(terminalOnly(cli, sessions ?? []), query)),
    [cli, sessions, query, hideCli],
  )
  const filedShown = useMemo(() => filed(shown), [shown, unblocked])
  const options = useMemo(() => facets(filedShown, filter, names), [filedShown, filter, names])
  const kept = useMemo(() => applyFilters(filedShown, filter, names), [filedShown, filter, names])
  const groups = useMemo(() => groupBy(view, kept, names), [view, kept, names])
  const deptTitle = (name: string) => {
    const d = DEPARTMENTS.find((x) => x.name === name)
    if (d) return t(d.title)
    const p = profile?.departments.find((x) => x.name === name)
    return p ? (isAr && p.title_ar) || p.title : name
  }
  const subTitle = (dept: string, sub: string) => {
    const x = profile?.departments.find((d) => d.name === dept)?.subs?.find((y) => y.name === sub)
    return x ? (isAr && x.title_ar) || x.title : sub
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

  const resumeAll = async (group: string, rows: Session[]) => {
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
            { jobId, session: s.id, driver: s.driver, repo: s.repo, department: s.department, title: s.title, taskId: s.task ?? null, sub: s.sub ?? null, block: s.block ?? null },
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

  const startRename = (s: Session) => {
    editDone.current = false
    setConfirm(null)
    setRenaming({ id: s.id, draft: s.title })
  }

  const finishRename = async (s: Session, save: boolean) => {
    if (editDone.current) return
    editDone.current = true
    const draft = (renaming?.draft ?? "").trim()
    setRenaming(null)
    if (!save || draft.length < 1 || draft.length > 120 || draft === s.title) return
    const next = await renameSession(s.id, draft).catch(() => null)
    if (next) setSessions((all) => (all ?? []).map((x) => (x.id === s.id ? { ...x, title: next.title } : x)))
  }

  /** Re-files the session under `block` (null: the whole repo), keeping its sub-department. */
  const moveTo = async (s: Session, block: string | null) => {
    const next = await setSessionContext(s.id, s.sub ?? null, block)
    setSessions((all) => (all ?? []).map((x) => (x.id === s.id ? { ...x, block: next.block, sub: next.sub } : x)))
    setUnblocked((all) => {
      const out = new Set(all)
      if (block) out.delete(s.id)
      else out.add(s.id)
      try {
        localStorage.setItem(UNBLOCKED_KEY, JSON.stringify([...out]))
      } catch {}
      return out
    })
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
        <Link href={href} aria-label={`${t(COPY.resume)}: ${name}`} title={t(COPY.resume)} className={iconButton}>
          <PlayIcon className="size-4 rtl:rotate-180" aria-hidden />
        </Link>
        {s.repo && (names[s.repo]?.length ?? 0) > 0 && (
          <MoveToBlock isAr={isAr} name={name} current={blockFor(s)} blocks={names[s.repo] ?? []} onMove={(b) => moveTo(s, b)} />
        )}
        <button type="button" onClick={() => startRename(s)} aria-label={`${t(COPY.rename)}: ${name}`} title={t(COPY.rename)} className={iconButton}>
          <PencilIcon className="size-4" aria-hidden />
        </button>
        <button type="button" onClick={() => setConfirm(s.id)} aria-label={`${t(COPY.remove)}: ${name}`} title={t(COPY.remove)} className={iconButton}>
          <Trash2Icon className="size-4" aria-hidden />
        </button>
      </span>
    )
  }

  const now = Date.now() / 1000
  const busy = runGroup !== null

  /** A group's header: the day, `repo › block` with the repo's logo, or `department › sub` with its icon. */
  const groupTitle = (g: Group): React.ReactNode => {
    if (g.day) return t(COPY.groups[g.day])
    if (view === "department") {
      const Icon = deptIcon(g.department ?? "")
      return (
        <span className="inline-flex items-center gap-1.5">
          <Icon className="size-4" aria-hidden />
          {deptTitle(g.department ?? "")}
          {g.sub && <> › {subTitle(g.department ?? "", g.sub)}</>}
        </span>
      )
    }
    if (!g.repo) return t(COPY.noRepo)
    return (
      <span className="inline-flex items-center gap-1.5">
        <RepoLogo name={g.repo} className="size-4" />
        <bdi dir="ltr">{g.repo}{g.block && <> › {g.block}</>}</bdi>
      </span>
    )
  }

  const groupAction = (group: string, rows: Session[]) => {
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
      {sessions !== null && sessions.length > 0 && (
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <div role="group" aria-label={t(COPY.view)} className="bg-muted flex shrink-0 rounded-full p-0.5">
              {VIEWS.map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={view === v}
                  onClick={() => setView(v)}
                  className={cn("rounded-full px-3 py-1 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring", view === v ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}
                >
                  {t(COPY.views[v])}
                </button>
              ))}
            </div>
            <MenuSelect
              isAr={isAr}
              label={t(COPY.department)}
              icon={filter.department ? createElement(deptIcon(filter.department), { className: "size-4 shrink-0", "aria-hidden": true }) : null}
              allIcon={<LayoutGridIcon className="size-4 shrink-0" aria-hidden />}
              allLabel={t(COPY.allDepartments)}
              value={filter.department}
              onChange={(k) => updateFilter({ ...filter, department: k, sub: null })}
              options={options.department.map((o) => {
                const I = deptIcon(o.key)
                return { key: o.key, label: deptTitle(o.key), icon: <I className="size-4" aria-hidden />, count: o.count }
              })}
            />
            {options.sub.length > 0 && filter.department && (
              <MenuSelect
                isAr={isAr}
                label={t(COPY.sub)}
                icon={<ListTreeIcon className="size-4 shrink-0" aria-hidden />}
                allIcon={<ListTreeIcon className="size-4 shrink-0" aria-hidden />}
                allLabel={t(COPY.allSubs)}
                value={filter.sub}
                onChange={(k) => updateFilter({ ...filter, sub: k })}
                options={options.sub.map((o) => ({
                  key: o.key,
                  label: subTitle(filter.department ?? "", o.key),
                  icon: <ListTreeIcon className="size-4" aria-hidden />,
                  count: o.count,
                }))}
              />
            )}
            <MenuSelect
              isAr={isAr}
              label={t(COPY.repository)}
              icon={
                filter.repo === NO_REPO ? (
                  <RepoIcon className="size-4 shrink-0" />
                ) : filter.repo ? (
                  <RepoLogo name={filter.repo} className="size-4 shrink-0" />
                ) : null
              }
              allIcon={<RepoIcon className="size-4 shrink-0" />}
              allLabel={t(COPY.allRepos)}
              value={filter.repo}
              onChange={(k) => updateFilter({ ...filter, repo: k, block: null })}
              options={options.repo.map((o) => ({
                key: o.key,
                label: o.key === NO_REPO ? t(COPY.noRepo) : o.key,
                icon: o.key === NO_REPO ? <RepoIcon className="size-4" /> : <RepoLogo name={o.key} className="size-4" />,
                count: o.count,
                ltr: o.key !== NO_REPO,
              }))}
            />
            {options.block.length > 0 && (
              <MenuSelect
                isAr={isAr}
                label={t(COPY.block)}
                icon={<BoxIcon className="size-4 shrink-0" aria-hidden />}
                allIcon={<BoxIcon className="size-4 shrink-0" aria-hidden />}
                allLabel={t(COPY.allBlocks)}
                value={filter.block}
                onChange={(k) => updateFilter({ ...filter, block: k })}
                options={options.block.map((o) => ({
                  key: o.key,
                  label: o.key === WHOLE_REPO ? t(COPY.wholeRepo) : o.key,
                  icon: <BoxIcon className="size-4" aria-hidden />,
                  count: o.count,
                  ltr: o.key !== WHOLE_REPO,
                }))}
              />
            )}
            {filterOn && (
              <button type="button" onClick={() => updateFilter(NO_FILTER)} className={quiet}>{t(COPY.clear)}</button>
            )}
            {total > 5 && (
              <label className="bg-background ms-auto flex min-w-40 flex-1 items-center gap-2 rounded-full px-3 py-1.5 sm:max-w-64">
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
          </div>
        </div>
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
      {(query || filterOn) && total > 0 && groups.length === 0 && cliOnly.length === 0 && (
        <div className="flex items-center gap-2">
          <p className="text-muted-foreground">{t(COPY.noMatch)}</p>
          {filterOn && <button type="button" onClick={() => updateFilter(NO_FILTER)} className={quiet}>{t(COPY.clear)}</button>}
        </div>
      )}
      {groups.map((g) => (
        <Section key={g.key} title={groupTitle(g)} action={groupAction(g.key, g.rows)}>
          <Panel>
            {g.rows.map((s) => {
              const name = s.title || t(COPY.untitled)
              const href = `/${lang}/?s=${encodeURIComponent(s.id)}`
              const block = blockFor(s)
              const editing = renaming?.id === s.id
              return (
                <Row
                  key={s.id}
                  icon={deptIcon(s.department)}
                  repo={s.repo}
                  title={
                    <>
                      {block && <><strong dir="ltr" className="font-semibold">{block}</strong>{" "}</>}
                      {name}
                    </>
                  }
                  href={href}
                  chip={s.task ?? undefined}
                  editor={
                    editing ? (
                      <input
                        autoFocus
                        dir="auto"
                        maxLength={120}
                        value={renaming.draft}
                        aria-label={`${t(COPY.rename)}: ${name}`}
                        onFocus={(e) => e.currentTarget.select()}
                        onChange={(e) => setRenaming({ id: s.id, draft: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void finishRename(s, true)
                          else if (e.key === "Escape") void finishRename(s, false)
                        }}
                        onBlur={() => void finishRename(s, true)}
                        className="border-border focus:border-foreground/40 bg-background w-full min-w-0 rounded-md border px-2 py-0.5 font-medium outline-none"
                      />
                    ) : undefined
                  }
                  meta={
                    <>
                      {deptTitle(s.department)}
                      {s.sub && <> › {subTitle(s.department, s.sub)}</>}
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
                  repo={cliRepo}
                  title={name}
                  href={href}
                  meta={
                    <>
                      {cliRepo && <><bdi dir="ltr">{cliRepo}</bdi> · </>}
                      {relativeTime(s.updatedAt, now, isAr)}
                    </>
                  }
                  actions={
                    <Link href={href} aria-label={`${t(COPY.resume)}: ${name}`} title={t(COPY.resume)} className={iconButton}>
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
