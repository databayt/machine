"use client"

import { useEffect, useMemo, useRef, useState } from "react"

import type { Locale } from "@/components/local/config"
import { PageShell, Section } from "../shell/page"
import { SessionsSkeleton } from "./loading"
import { OpenInMachine, useInMachine } from "../shell/content"
import { useWorkingContext } from "../chat/context"
import { listBlocks } from "../chat/actions"
import { deptIcon } from "../chat/department-select"
import { departmentNamed } from "../chat/repos"
import { DEPARTMENTS } from "../plugins/registry"
import { listCliSessions, listSessions, removeSession, setSessionContext } from "./actions"
import { terminalOnly } from "./cli-pure"
import {
  allFacets,
  applyFilters,
  blockOf,
  facets,
  filterSessions,
  groupBy,
  NO_FILTER,
  relativeTime,
  sanitizeFilter,
  type BlockNames,
  type Filter,
  type View,
} from "./resume-pure"
import type { CliSession, Session } from "./types"
import { COPY, FILTER_KEY, quiet, UNBLOCKED_KEY, VIEW_KEY, type Copy } from "./config"
import { FilterBar } from "./filters"
import { CliRows } from "./cli-rows"
import { GroupAction, GroupTitle } from "./group-head"
import { Panel, RenameField, Row, RowActions } from "./row"
import { useRename } from "./use-rename"
import { useRestoredChoices } from "./use-restore-choices"
import { useSeatRows } from "./use-seat-rows"
import { parseSeatRow, seatHref } from "../chat/seat-thread-pure"
import { useResumeAll } from "./use-resume-all"

/** Every chat on this machine, by day, as one registry panel per day: open one, resume it, or delete it. */
export default function SessionsContent({ lang }: { lang: Locale }): React.JSX.Element | null {
  const isAr = lang === "ar"
  const t = (k: Copy) => (isAr ? k.ar : k.en)
  const inApp = useInMachine()
  const [sessions, setSessions] = useState<Session[] | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const { repo, profile } = useWorkingContext(inApp === true)
  const [cli, setCli] = useState<CliSession[]>([])
  const seatRows = useSeatRows(inApp === true)
  const [query, setQuery] = useState("")
  const [view, setViewState] = useState<View>("block")
  const [filter, setFilter] = useState<Filter>(NO_FILTER)
  // Block names per repo (kun's index), loaded once per repo that appears in the list.
  const [names, setNames] = useState<BlockNames>({})
  // Sessions moved to "All": their title may still name a block, so inference stays off for them.
  const [unblocked, setUnblocked] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(UNBLOCKED_KEY) ?? "[]") as string[])
    } catch {
      return new Set()
    }
  })
  const blockFor = (s: Session) => (unblocked.has(s.id) ? null : blockOf(s, names))
  // Moved to "All": an empty block, which the grouping reads as no block rather than guessing one.
  const filed = (rows: Session[]) => rows.map((s) => (unblocked.has(s.id) && !s.block ? { ...s, block: "" } : s))
  const asked = useRef(new Set<string>())
  const { renaming, setRenaming, startRename, finishRename } = useRename(setConfirm, setSessions)
  const { askAll, setAskAll, runGroup, resumeAll, stopAll, status } = useResumeAll(t, setSessions)
  useRestoredChoices(setViewState, setFilter)

  const updateFilter = (f: Filter) => {
    setFilter(f)
    try {
      if (f === NO_FILTER || Object.values(f).every((v) => v === null)) localStorage.removeItem(FILTER_KEY)
      else localStorage.setItem(FILTER_KEY, JSON.stringify(f))
    } catch {}
  }
  const filterOn = Object.values(filter).some((v) => v !== null)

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

  const total = (sessions?.length ?? 0) + cli.length + seatRows.length
  const shown = useMemo(() => filterSessions([...(sessions ?? []), ...seatRows], query), [sessions, seatRows, query])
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
    const p = departmentNamed(profile, name)
    return p ? (isAr && p.title_ar) || p.title : name
  }
  const subTitle = (dept: string, sub: string) => {
    const x = departmentNamed(profile, dept)?.subs?.find((y) => y.name === sub)
    return x ? (isAr && x.title_ar) || x.title : sub
  }

  if (inApp === null)
    return (
      <PageShell title={t(COPY.title)}>
        <SessionsSkeleton />
      </PageShell>
    )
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

  const actions = (s: Session, href: string, name: string) => (
    <RowActions
      s={s}
      href={href}
      name={name}
      t={t}
      isAr={isAr}
      confirm={confirm}
      setConfirm={setConfirm}
      remove={remove}
      startRename={startRename}
      names={names}
      current={blockFor(s)}
      onMove={(b) => moveTo(s, b)}
    />
  )

  const now = Date.now() / 1000

  return (
    <PageShell title={t(COPY.title)}>
      {sessions?.length === 0 && cli.length === 0 && seatRows.length === 0 && <p className="text-muted-foreground">{t(COPY.empty)}</p>}
      {sessions !== null && sessions.length + seatRows.length > 0 && (
        <div className="flex min-w-0 flex-col gap-2">
          <FilterBar
            isAr={isAr}
            t={t}
            view={view}
            setView={setView}
            filter={filter}
            updateFilter={updateFilter}
            filterOn={filterOn}
            options={options}
            deptTitle={deptTitle}
            subTitle={subTitle}
            total={total}
            query={query}
            setQuery={setQuery}
          />
        </div>
      )}
      {sessions === null && <SessionsSkeleton />}
      {(query || filterOn) && total > 0 && groups.length === 0 && cliOnly.length === 0 && (
        <div className="flex items-center gap-2">
          <p className="text-muted-foreground">{t(COPY.noMatch)}</p>
          {filterOn && <button type="button" onClick={() => updateFilter(NO_FILTER)} className={quiet}>{t(COPY.clear)}</button>}
        </div>
      )}
      {groups.map((g) => (
        <Section key={g.key} title={<GroupTitle g={g} view={view} t={t} deptTitle={deptTitle} subTitle={subTitle} />}
          action={<GroupAction group={g.key} rows={g.rows} t={t} runGroup={runGroup} askAll={askAll} setAskAll={setAskAll} stopAll={stopAll} resumeAll={resumeAll} />}>
          <Panel>
            {g.rows.map((s) => {
              const name = s.title || t(COPY.untitled)
              const seat = parseSeatRow(s.id)
              const href = seat ? seatHref(lang, { seat: seat.seat, id: seat.thread }) : `/${lang}/?s=${encodeURIComponent(s.id)}`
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
                      <RenameField
                        name={name}
                        draft={renaming.draft}
                        t={t}
                        onDraft={(draft) => setRenaming({ id: s.id, draft })}
                        onFinish={(save) => finishRename(s, save)}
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
      {cliOnly.length > 0 && <CliRows lang={lang} isAr={isAr} t={t} rows={cliOnly} repo={cliRepo} now={now} />}
    </PageShell>
  )
}

