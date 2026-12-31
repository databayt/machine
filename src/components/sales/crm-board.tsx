"use client"

// sales — the CRM board of one repo and sub (Schools, Tenants, Businesses, Board, Due): a search, a small Add, and one compact
// line per record under quiet stage labels. kun holds every rule (which stages, which move asks a yes, what a duplicate is);
// this only draws its answers. A phone is typed, sent and never shown again; the board never holds one.
import { useCallback, useEffect, useRef, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { liveKey } from "@/lib/live-lease"

import { ErrorLine, Muted } from "../support/parts"
import { crmList, crmUpdate, crmWatch } from "./actions"
import { REPOS, SUBS, boardGroups, guardOf, rollbackStage, stageKey, withStage } from "./board"
import { copy } from "./config"
import { AddForm, stayOnEnter } from "./crm-add-form"
import { AskDialog, type Ask } from "./crm-ask-dialog"
import { RecordRow } from "./crm-row"
import { LaneQueue } from "./lane-queue"
import { Num } from "./parts"
import { PaidConfirm, type StartFormula } from "./row-actions"
import { errorText } from "./show"
import type { CrmList, CrmRecord } from "./types"
import { useKept } from "./use-kept"
import { activeWorkspace, workspaceChoices } from "./workspace"

const DEBOUNCE_MS = 300

export function CrmBoard({ repo: gearRepo, sub, lang, onFormula, fixed }: { repo: string; sub: string; lang: Locale; onFormula?: StartFormula; /** One workspace only: the Queue's lane already says which. */ fixed?: boolean }) {
  // The gear's repo is the default workspace; the selector below switches to the other CRM (hogwarts | mkan) without leaving the tab.
  const [picked, setPicked] = useState<string | null>(null)
  useEffect(() => setPicked(null), [gearRepo])
  const repo = activeWorkspace(gearRepo, picked)
  const isAr = lang === "ar"
  const t = tr(isAr)
  const known = (REPOS as readonly string[]).includes(repo) && (SUBS as readonly string[]).includes(sub)
  const [q, setQ] = useState("")
  const [dq, setDq] = useState("")
  // The board itself is live: Rust reads it every minute while this window holds the lease (one producer per repo and sub,
  // so another board's records never arrive here) and sends it when it changed. A search is another read of the same board:
  // it is asked once per query and again after an action, and the last list stays on screen until its answer comes.
  const board = useKept<CrmList>({
    event: `${liveKey("sales-crm", repo, sub)}://live`,
    read: () => crmList(repo, sub),
    watch: (on) => crmWatch(on, repo, sub),
    enabled: known,
  })
  const [found, setFound] = useState<CrmList | null>(null)
  const [foundError, setFoundError] = useState<string | null>(null)
  const searching = dq !== ""
  const list = searching ? (found ?? board.value) : board.value
  const error = searching ? foundError : board.error
  const boardNow = useRef<CrmList | null>(null)
  boardNow.current = board.value
  // An optimistic edit (and its rollback) reads the newest list, not the one of the render that started it.
  const setList = (f: (l: CrmList | null) => CrmList | null) => (searching ? setFound((prev) => f(prev ?? boardNow.current)) : board.update(f))
  const [rowError, setRowError] = useState<string | null>(null)
  const [ask, setAsk] = useState<Ask | null>(null)
  const [paying, setPaying] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const round = useRef(0)

  useEffect(() => {
    const id = setTimeout(() => setDq(q.trim()), DEBOUNCE_MS)
    return () => clearTimeout(id)
  }, [q])
  // Another repo or sub is another board: nothing of the last one stays.
  useEffect(() => {
    setQ("")
    setDq("")
    setFound(null)
    setFoundError(null)
    setRowError(null)
    setAdding(false)
  }, [repo, sub])

  const search = useCallback(async () => {
    if (!known || !dq) return setFound(null)
    const mine = ++round.current
    try {
      const l = await crmList(repo, sub, dq)
      if (mine !== round.current) return
      setFound(l)
      setFoundError(null)
    } catch (e) {
      if (mine === round.current) setFoundError(errorText(e))
    }
  }, [known, repo, sub, dq])
  useEffect(() => {
    void search()
  }, [search])
  // Leaving a search shows the board again: ask for it now, so a record just added is in it.
  const lastDq = useRef(dq)
  useEffect(() => {
    if (lastDq.current && !dq) void board.reload()
    lastDq.current = dq
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dq])
  /** Asks again now (after an action): the search when one is typed, else the board. */
  const load = useCallback(async () => {
    if (searching) await search()
    else await board.reload()
  }, [searching, search, board])

  /** Moves a record at once and takes it back, with the reason, when kun says no. `confirm` is sent only after a yes. */
  const move = async (rec: CrmRecord, stage: string, confirm = false) => {
    const from = rec.stage
    setRowError(null)
    setList((l) => l && { ...l, records: withStage(l.records, rec.id, stage) })
    const back = () => setList((l) => l && { ...l, records: rollbackStage(l.records, rec.id, stage, from) })
    try {
      const r = await crmUpdate(repo, sub, rec.id, { stage }, confirm)
      if (r.ok) return void load()
      back()
      if (r.reason === "use_paid") setPaying(rec.id)
      else if (r.reason === "confirm") setAsk({ kind: "confirm", rec, stage, why: r.why })
      else setRowError(t(copy.refused))
    } catch (e) {
      back()
      setRowError(errorText(e))
    }
  }
  const pick = (rec: CrmRecord, stage: string) => {
    if (!list || stage === rec.stage) return
    if (repo === "hogwarts" && stage === "PAID") return setPaying(rec.id)
    const why = guardOf(list.stages, stage)
    if (why) setAsk({ kind: "confirm", rec, stage, why })
    else void move(rec, stage)
  }

  if (!known) return null
  if (!list) return error ? <ErrorLine error={`${t(copy.boardFailed)} ${error}`} /> : <Muted>{t(copy.loading)}</Muted>
  const groups = boardGroups(list.stages, list.records)
  const word = (stage: string) => {
    const w = copy.stageWords[stageKey(stage) as keyof typeof copy.stageWords]
    return w ? t(w) : stage
  }
  const row = (r: CrmRecord) => <RecordRow rec={r} repo={repo} sub={sub} list={list} t={t} word={word} onPick={(s) => pick(r, s)} onAsk={(kind) => setAsk({ kind, rec: r })} onPaid={() => setPaying(r.id)} onChange={() => void load()} onFormula={onFormula} />
  const whole = (
    <div className="flex flex-col gap-2">
      <div className={fixed ? "hidden" : "flex items-center gap-1"} role="tablist" aria-label="workspace">
        {workspaceChoices(gearRepo).map((w) => (
          <Button key={w} type="button" role="tab" aria-selected={w === repo} size="sm" variant={w === repo ? "secondary" : "ghost"} className="h-7 rounded-full px-3 text-xs" onClick={() => setPicked(w)}>
            {w}
          </Button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <Input dir="auto" value={q} placeholder={t(copy.search)} aria-label={t(copy.search)} className="h-8 flex-1 text-sm" onChange={(e) => setQ(e.target.value)} onKeyDown={stayOnEnter} />
        {list.canAdd && !adding ? (
          <Button type="button" size="sm" variant="ghost" className="h-7 rounded-full px-3 text-xs" onClick={() => setAdding(true)}>
            + {t(copy.add)}
          </Button>
        ) : null}
      </div>
      {adding ? <AddForm repo={repo} sub={sub} t={t} word={word} onClose={() => setAdding(false)} onAdded={() => { setAdding(false); setQ(""); void load() }} /> : null}
      <ErrorLine error={error ? `${t(copy.boardFailed)} ${error}` : rowError} />
      {groups.length === 0 ? <Muted>{dq ? t(copy.noMatches) : t(copy.noRecords)}</Muted> : null}
      {groups.map((g) => (
        <section key={g.stage} className="flex flex-col">
          <p className="text-muted-foreground flex items-baseline gap-1.5 pt-1 text-xs">
            <span>{word(g.stage)}</span>
            <Num>{g.records.length}</Num>
          </p>
          <ul className="divide-foreground/10 flex flex-col divide-y">
            {g.records.map((r) => (
              <li key={r.id} className="py-1.5">
                {row(r)}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {list.more ? <Muted className="text-xs">{t(copy.moreRecords)}</Muted> : null}
    </div>
  )
  return (
    <>
      {fixed ? (
        <div className="flex flex-col gap-2">
          <ErrorLine error={error ? `${t(copy.boardFailed)} ${error}` : rowError} />
          {groups.length === 0 ? <Muted>{t(copy.noRecords)}</Muted> : null}
          <LaneQueue items={groups.flatMap((g) => g.records)} keyOf={(r) => r.id} lang={lang} render={row} onClosed={() => { setQ(""); setAdding(false) }}>
            {whole}
          </LaneQueue>
        </div>
      ) : (
        whole
      )}
      <AskDialog ask={ask} repo={repo} sub={sub} list={list} t={t} isAr={isAr} onClose={() => setAsk(null)} onYes={(rec, stage) => void move(rec, stage, true)} onChange={() => void load()} />
      <PaidConfirm companyId={paying ?? ""} t={t} open={paying !== null} onOpenChange={(o) => !o && setPaying(null)} onChange={() => void load()} />
    </>
  )
}
