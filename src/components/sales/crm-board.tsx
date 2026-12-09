"use client"

// sales — the CRM board of one repo and sub (Schools, Tenants, Businesses, Board, Due): a search, a small Add, and one compact
// line per record under quiet stage labels. kun holds every rule (which stages, which move asks a yes, what a duplicate is);
// this only draws its answers. A phone is typed, sent and never shown again; the board never holds one.
import { MoreHorizontalIcon } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { liveKey } from "@/lib/live-lease"

import { ErrorLine, Muted, Pill, useAction, type T } from "../support/parts"
import { crmAdd, crmList, crmNote, crmUpdate, crmWatch, crmWhatsapp, logTouch } from "./actions"
import { copy } from "./config"
import { REPOS, SUBS, boardGroups, canEditPhone, cleanNote, errorText, guardOf, internationalPhone, rollbackStage, schoolName, stageKey, stageOptions, withStage, NOTE_MAX } from "./pure"
import { FormulaItems, PaidConfirm, type StartFormula } from "./row-actions"
import type { CrmList, CrmMatch, CrmRecord, Why } from "./types"
import { useKept } from "./use-kept"
import { Num, WhatsappIcon } from "./views"

const DEBOUNCE_MS = 300

type Ask =
  | { kind: "confirm"; rec: CrmRecord; stage: string; why: Why | null }
  | { kind: "note" | "owner" | "phone"; rec: CrmRecord }

export function CrmBoard({ repo, sub, lang, onFormula }: { repo: string; sub: string; lang: Locale; onFormula?: StartFormula }) {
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
  return (
    <div className="flex flex-col gap-2">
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
                <Row rec={r} repo={repo} sub={sub} list={list} t={t} word={word} onPick={(s) => pick(r, s)} onAsk={(kind) => setAsk({ kind, rec: r })} onPaid={() => setPaying(r.id)} onChange={() => void load()} onFormula={onFormula} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {list.more ? <Muted className="text-xs">{t(copy.moreRecords)}</Muted> : null}
      <AskDialog ask={ask} repo={repo} sub={sub} list={list} t={t} isAr={isAr} onClose={() => setAsk(null)} onYes={(rec, stage) => void move(rec, stage, true)} onChange={() => void load()} />
      <PaidConfirm companyId={paying ?? ""} t={t} open={paying !== null} onOpenChange={(o) => !o && setPaying(null)} onChange={() => void load()} />
    </div>
  )
}

/** One record on one line: name over `line · owner`, the stage select, WhatsApp and ⋯. */
function Row({ rec, repo, sub, list, t, word, onPick, onAsk, onPaid, onChange, onFormula }: { rec: CrmRecord; repo: string; sub: string; list: CrmList; t: T; word: (s: string) => string; onPick: (stage: string) => void; onAsk: (kind: "note" | "owner" | "phone") => void; onPaid: () => void; onChange: () => void; onFormula?: StartFormula }) {
  const wa = useAction()
  const hand = useAction()
  const sub2 = [rec.line, rec.owner].filter(Boolean).join(" · ")
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1">
          {/* <bdi>: an Arabic name keeps its own order and still starts at the row's edge in the English app. */}
          <p className="truncate text-sm font-medium">
            <bdi>{schoolName(rec.name, t(copy.fromChat)) || t(copy.noName)}</bdi>
          </p>
          {sub2 ? (
            <p className="text-muted-foreground truncate text-xs">
              <bdi>{sub2}</bdi>
            </p>
          ) : null}
        </div>
        <select aria-label={t(copy.stage)} value={rec.stage} onChange={(e) => onPick(e.target.value)} className="bg-muted text-muted-foreground h-7 max-w-[8.5rem] shrink-0 rounded-full px-2 text-xs outline-none">
          {stageOptions(list.stages, rec.stage).map((s) => (
            <option key={s} value={s}>
              {word(s)}
            </option>
          ))}
        </select>
        <Button type="button" size="icon" variant="ghost" className="size-7 shrink-0 rounded-full" aria-label={t(copy.openWhatsapp)} title={t(copy.openWhatsapp)} disabled={wa.busy} onClick={() => void wa.run(() => crmWhatsapp(repo, sub, rec.id))}>
          <WhatsappIcon className="size-[18px]" />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" size="icon" variant="ghost" className="size-7 shrink-0 rounded-full" disabled={hand.busy} aria-label={t(copy.more)} title={t(copy.more)}>
              <MoreHorizontalIcon className="size-4" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="z-[120]">
            <DropdownMenuItem onSelect={() => onAsk("note")}>{t(copy.note)}</DropdownMenuItem>
            {list.canOwn && list.members.length > 0 ? <DropdownMenuItem onSelect={() => onAsk("owner")}>{t(copy.owner)}</DropdownMenuItem> : null}
            {canEditPhone(repo, sub) ? <DropdownMenuItem onSelect={() => onAsk("phone")}>{t(copy.phone)}</DropdownMenuItem> : null}
            {repo === "hogwarts" ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void hand.run(async () => { await logTouch(rec.id, "replied"); onChange() })}>{t(copy.markReplied)}</DropdownMenuItem>
                <DropdownMenuItem onSelect={onPaid}>{t(copy.markPaid)}</DropdownMenuItem>
                <FormulaItems companyId={rec.id} t={t} onFormula={onFormula} />
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <ErrorLine error={wa.error ?? hand.error} />
    </div>
  )
}

/** The one small dialog: a guarded move's yes, a note, the owner, or a phone (typed here, sent, and gone). */
function AskDialog({ ask, repo, sub, list, t, isAr, onClose, onYes, onChange }: { ask: Ask | null; repo: string; sub: string; list: CrmList; t: T; isAr: boolean; onClose: () => void; onYes: (rec: CrmRecord, stage: string) => void; onChange: () => void }) {
  const act = useAction()
  const [text, setText] = useState("")
  const [owner, setOwner] = useState("")
  const [bad, setBad] = useState(false)
  // A fresh dialog starts empty: a phone typed before is never shown again.
  useEffect(() => {
    setText("")
    setBad(false)
    setOwner(ask && ask.kind === "owner" ? ask.rec.ownerId : "")
  }, [ask])
  const close = () => !act.busy && onClose()
  const done = () => {
    setText("")
    onClose()
    onChange()
  }
  const save = () => {
    if (!ask || ask.kind === "confirm") return
    const rec = ask.rec
    if (ask.kind === "note") {
      const note = cleanNote(text)
      if (note) void act.run(async () => { await crmNote(repo, sub, rec.id, note); done() })
    } else if (ask.kind === "owner") {
      if (owner) void act.run(async () => { await crmUpdate(repo, sub, rec.id, { ownerId: owner }); done() })
    } else {
      const phone = internationalPhone(text)
      if (!phone) return setBad(true)
      void act.run(async () => {
        const r = await crmUpdate(repo, sub, rec.id, { phone })
        if (!r.ok) throw new Error(t(copy.refused))
        done()
      })
    }
  }
  const title = !ask ? "" : ask.kind === "confirm" ? t(copy.sure) : ask.kind === "note" ? t(copy.note) : ask.kind === "owner" ? t(copy.owner) : t(copy.phone)
  return (
    <Dialog open={ask !== null} onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        {ask?.kind === "confirm" ? (
          <>
            <DialogDescription className="text-muted-foreground mt-1 text-sm">{ask.why ? (isAr ? ask.why.ar || ask.why.en : ask.why.en || ask.why.ar) : ""}</DialogDescription>
            <div className="mt-4 flex justify-end gap-2">
              <Pill onClick={onClose}>{t(copy.cancel)}</Pill>
              <Pill variant="default" onClick={() => { onClose(); onYes(ask.rec, ask.stage) }}>
                {t(copy.yesAnswer)}
              </Pill>
            </div>
          </>
        ) : ask ? (
          <form className="mt-3 flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); save() }}>
            <DialogDescription className="sr-only">{title}</DialogDescription>
            {ask.kind === "owner" ? (
              <select aria-label={t(copy.owner)} value={owner} onChange={(e) => setOwner(e.target.value)} className="bg-muted h-9 rounded-md px-2 text-sm outline-none">
                <option value="">{t(copy.noOwner)}</option>
                {list.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            ) : (
              <Input
                autoFocus
                dir={ask.kind === "phone" ? "ltr" : "auto"}
                type={ask.kind === "phone" ? "tel" : "text"}
                autoComplete="off"
                value={text}
                maxLength={ask.kind === "note" ? NOTE_MAX : 32}
                placeholder={ask.kind === "phone" ? "+249…" : t(copy.noteLabel)}
                aria-label={title}
                onChange={(e) => { setText(e.target.value); setBad(false) }}
              />
            )}
            {ask.kind === "phone" ? <p className="text-muted-foreground text-xs">{bad ? t(copy.phoneBad) : t(copy.phoneHint)}</p> : null}
            <ErrorLine error={act.error} />
            <div className="flex justify-end gap-2">
              <Pill disabled={act.busy} onClick={close}>
                {t(copy.cancel)}
              </Pill>
              <Button type="submit" size="sm" className="rounded-full" disabled={act.busy || (ask.kind === "owner" && !owner)}>
                {act.busy ? t(copy.saving) : t(copy.save)}
              </Button>
            </div>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

/** Enter in one of the menu's own inputs must not submit the chat box around it. True when it was that Enter (not an IME's). */
function stayOnEnter(e: React.KeyboardEvent): boolean {
  if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return false
  e.preventDefault()
  return !e.nativeEvent.isComposing
}

/** Name, phone, city. The same phone is refused with its record; a similar name is listed, and the person may add anyway. */
function AddForm({ repo, sub, t, word, onClose, onAdded }: { repo: string; sub: string; t: T; word: (s: string) => string; onClose: () => void; onAdded: () => void }) {
  const act = useAction()
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [city, setCity] = useState("")
  const [bad, setBad] = useState(false)
  const [matches, setMatches] = useState<CrmMatch[]>([])
  // The name the similar records were listed for: a changed name is checked again.
  const [similarTo, setSimilarTo] = useState("")
  const anyway = matches.length > 0 && similarTo !== "" && similarTo === name.trim()
  const submit = () => {
    const typed = phone.trim()
    const sendable = typed ? internationalPhone(typed) : ""
    if (sendable === null) return setBad(true)
    if (!name.trim()) return
    setMatches([])
    void act.run(async () => {
      const r = await crmAdd(repo, sub, name.trim(), sendable, city.trim(), anyway)
      if (r.ok) return onAdded()
      setSimilarTo(r.reason === "similar" ? name.trim() : "")
      if (r.reason === "duplicate" || r.reason === "similar") setMatches(r.matches)
      else throw new Error(t(copy.refused))
    })
  }
  return (
    // Not a <form>: the menu is already inside the chat box's form, and a nested one submits the box.
    <div role="group" aria-label={t(copy.add)} className="bg-muted/50 flex flex-col gap-2 rounded-xl p-2" onKeyDown={(e) => { if (stayOnEnter(e) && !act.busy) submit() }}>
      <Input autoFocus dir="auto" value={name} maxLength={120} placeholder={t(copy.addName)} aria-label={t(copy.addName)} className="h-8 text-sm" onChange={(e) => setName(e.target.value)} />
      <div className="grid grid-cols-2 gap-2">
        <Input dir="ltr" type="tel" autoComplete="off" value={phone} maxLength={32} placeholder="+249…" aria-label={t(copy.addPhone)} className="h-8 text-sm" onChange={(e) => { setPhone(e.target.value); setBad(false) }} />
        <Input dir="auto" value={city} maxLength={60} placeholder={t(copy.addCity)} aria-label={t(copy.addCity)} className="h-8 text-sm" onChange={(e) => setCity(e.target.value)} />
      </div>
      {bad ? <p className="text-destructive text-xs">{t(copy.phoneBad)}</p> : null}
      {matches.length > 0 ? (
        <div className="text-xs">
          <p className="text-muted-foreground">{t(similarTo ? copy.addSimilar : copy.addDuplicate)}</p>
          <ul>
            {matches.map((m) => (
              <li key={m.id} dir="auto" className="truncate">
                {m.name} · <span className="text-muted-foreground">{word(m.stage)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <ErrorLine error={act.error} />
      <div className="flex justify-end gap-2">
        <Pill disabled={act.busy} onClick={onClose}>
          {t(copy.cancel)}
        </Pill>
        <Button type="button" size="sm" className="rounded-full" disabled={act.busy || !name.trim()} onClick={submit}>
          {act.busy ? t(copy.adding) : t(anyway ? copy.addAnyway : copy.add)}
        </Button>
      </div>
    </div>
  )
}
