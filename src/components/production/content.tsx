"use client"

import { useEffect, useRef, useState } from "react"
import { CheckIcon, LockIcon, PlusIcon } from "lucide-react"

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"
import { stationCompose, stationSettings } from "../pack/actions"
import { tr } from "../chat/config"
import { filmData, listFilms, lockStage, type FilmData } from "./actions"
import { copy } from "./config"
import { type Light, STAGES, defaultFilm, defaultSettings, gateOf, lightOf } from "./film"
import type { FilmSummary } from "./types"
import {
  type Composed,
  FALLBACK_SETTINGS,
  type L,
  type SettingGroup,
  type SettingsDoc,
  composeLocal,
  initialPicks,
  parseCompose,
  parseSettings,
  pickKey,
  visibleOptions,
  withoutNew,
} from "./settings-pure"

/**
 * The settings panel above the chat box (the gear). Its tabs come from data (`station settings`): Film, Kind,
 * Audience, Format, Style, Stages; an older kun falls back to the choices hard-coded here. A choice on a NEW film only
 * composes the request (the composer shows it and sends it); on an open film it re-locks the stage that owns it.
 * Stage cards never fill the box: a tap brings the stage into the chat (`onStage`). Nothing here runs a model.
 */
export function ProductionStrip({
  isAr,
  repo,
  busy,
  onStage,
  onFilm,
  open,
  onOpenChange,
  onSettings,
  onCompose,
  refresh,
  selects,
  onTouch,
  holds,
}: {
  isAr: boolean
  repo: string
  /** A run is going: the status is read again when it ends. */
  busy: boolean
  /** A stage card was tapped: the chat shows that stage (no model run). */
  onStage: (stage: string) => void
  /** The selected film (null: a new film), so the chat can fill `project` for formulas that typed text reaches. */
  onFilm: (id: string | null) => void
  /** The settings panel is open: the composer's gear toggles it (the /social/publish pattern). */
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The choices' slots (without the reserved `new`), whenever they change: every later fill carries them. */
  onSettings: (slots: Record<string, string> | null) => void
  /** What the choices compose now (a formula with its filled slots, or no formula): the composer shows it. */
  onCompose: (composed: Composed | null) => void
  /** The chat changed the film's ledger (a script lock): read the settings and status again. */
  refresh: number
  /** The sub and block selects: drawn at the start of the tabs row, as in the generic panel. */
  selects?: React.ReactNode
  /** The person chose a setting of a NEW film's request (the clock of "enough" counts only these). `changed`: the choice is not what it was. */
  onTouch?: (key: string, changed: boolean) => void
  /** Props for the panel's root: what holds the clock of "enough" (a field with focus, an open list, a moving pointer). */
  holds?: React.HTMLAttributes<HTMLDivElement> & { ref?: React.Ref<HTMLDivElement> }
}) {
  const t = tr(isAr)
  const l = (x: L) => (isAr ? x.ar : x.en)
  const [films, setFilms] = useState<FilmSummary[]>([])
  const [id, setId] = useState<string | null>(null)
  /** The person chose "New film" on purpose: a refreshed list keeps it. */
  const chosenNew = useRef(false)
  const seen = useRef(-1)
  const [data, setData] = useState<FilmData | null>(null)
  const [tab, setTab] = useState<string>("stages")
  const tabInit = useRef(false)
  const [reload, setReload] = useState(0)

  // The films of the repo: read on mount, when the repo changes and when a run ends.
  useEffect(() => {
    if (busy) return
    let live = true
    void listFilms(repo || null).then((list) => {
      if (!live) return
      setFilms(list)
      // A film created since the last read (the plan was accepted) becomes the selected one.
      if (seen.current >= 0 && list.length > seen.current) chosenNew.current = false
      seen.current = list.length
      setId((cur) => (chosenNew.current ? null : defaultFilm(list, cur)))
    })
    return () => {
      live = false
    }
  }, [repo, busy, refresh])

  useEffect(() => {
    onFilm(id)
  }, [id, onFilm])

  // The selected film's status, shot list and manifest.
  useEffect(() => {
    if (!id) return setData(null)
    if (busy) return
    let live = true
    void filmData(id).then((d) => live && setData(d?.film.id === id ? d : null))
    return () => {
      live = false
    }
  }, [id, busy, refresh, reload])

  const current = data && data.film.id === id ? data : null
  const film = current?.film ?? null
  // Esc closes the panel, as in the CLI.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onOpenChange(false)
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onOpenChange])

  // The tabs and choices: the station's, else the ones hard-coded today. `picks` are the choice values on screen.
  const [doc, setDoc] = useState<SettingsDoc>(FALLBACK_SETTINGS)
  const [fallback, setFallback] = useState(true)
  const [picks, setPicks] = useState<Record<string, string>>({})
  const picksRef = useRef(picks)
  picksRef.current = picks
  const filmVariants = film?.variants.join(",") ?? ""
  useEffect(() => {
    if (busy) return
    let live = true
    void stationSettings("video", repo || null, id).then((raw) => {
      if (!live) return
      const parsed = parseSettings(raw)
      const d = parsed ?? FALLBACK_SETTINGS
      const hasFilm = !!id
      // Saved on this computer: a new film's choices; an open film's only when a lock was refused (or an older kun).
      const saved = readSaved(pickKey(id))
      const base = !parsed && id ? { ...defaultSettings(filmVariants ? filmVariants.split(",") : []) } : {}
      const keepKind = hasFilm && picksRef.current.kind ? { kind: picksRef.current.kind } : {}
      setDoc(d)
      setFallback(!parsed)
      setPicks(initialPicks(d, hasFilm, { ...base, ...saved, ...keepKind }))
    })
    return () => {
      live = false
    }
  }, [repo, id, busy, refresh, reload, filmVariants])

  // The first look: the Film tab when there is no film to work on, else the stages.
  useEffect(() => {
    if (tabInit.current || seen.current < 0) return
    tabInit.current = true
    if (films.length === 0) setTab("film")
  }, [films])
  const tabs = doc.tabs
  const shownTab = tabs.some((x) => x.id === tab) ? tab : (tabs[0]?.id ?? "film")

  // Every change of the choices composes the request again; its slots (never `new`) go to every later fill.
  const onComposeRef = useRef(onCompose)
  onComposeRef.current = onCompose
  const onSettingsRef = useRef(onSettings)
  onSettingsRef.current = onSettings
  useEffect(() => {
    if (Object.keys(picks).length === 0) return
    let live = true
    void (async () => {
      let c: Composed | null = null
      if (!fallback) c = parseCompose(await stationCompose("video", repo || null, id, picks))
      if (!c) c = composeLocal(fallback ? doc : FALLBACK_SETTINGS, picks, id)
      if (!live) return
      onComposeRef.current(c)
      onSettingsRef.current(withoutNew(c.set))
    })()
    return () => {
      live = false
    }
  }, [picks, fallback, doc, repo, id])

  const choose = (g: SettingGroup, value: string) => {
    const next = { ...picks, [g.key]: value }
    setPicks(next)
    if (!id) {
      onTouch?.(g.key, picks[g.key] !== value)
      return writeSaved(pickKey(null), next)
    }
    if (g.key === "kind") return
    const local = () => writeSaved(pickKey(id), next)
    // An open film's choice re-locks the stage that owns it; a kun that cannot falls back to saving it here.
    if (fallback || !g.stage) return local()
    lockStage(id, g.stage, { set: { [g.key]: value } }).then(() => setReload((n) => n + 1), local)
  }

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="relative leading-5" {...holds}>
      <div role="region" aria-label={t(copy.label)} className="mx-1 mt-2 border-t border-border/60 pb-1 pt-2">
        <Tabs value={shownTab} onValueChange={setTab} dir={isAr ? "rtl" : "ltr"} className="gap-3">
          {/* One row, as in the generic panel: sub, block, then the tabs. It stays put; only the content scrolls. */}
          <div className="flex flex-wrap items-center gap-x-1 gap-y-1 font-sans text-sm">
            {selects}
            <TabsList className="h-auto w-fit flex-wrap justify-start gap-x-4 gap-y-1 rounded-none bg-transparent p-0">
              {tabs.map((x) => (
                <TabsTrigger
                  key={x.id}
                  value={x.id}
                  // Keep focus in the box: Radix switches on mousedown and skips a prevented event, so switch here.
                  onMouseDown={(e) => {
                    e.preventDefault()
                    setTab(x.id)
                  }}
                  className="h-auto flex-none cursor-pointer rounded-none border-0 bg-transparent px-0 py-1 font-sans text-sm font-normal text-muted-foreground/70 shadow-none transition-colors duration-150 hover:text-foreground data-[state=active]:bg-transparent data-[state=active]:font-medium data-[state=active]:text-foreground data-[state=active]:shadow-none"
                >
                  {l(x.label)}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          {tabs.map((x) => (
            <TabsContent key={x.id} value={x.id} className="m-0 max-h-[min(38vh,20rem)] overflow-auto">
              {x.id === "stages" ? (
                <>
                {film ? null : <p className="pb-1 font-sans text-xs text-muted-foreground">{t(copy.pickFilm)}</p>}
                <ul className="flex flex-col divide-y divide-foreground/10 font-sans">
                  {(film ? film.stages.map((s) => s.name) : [...STAGES]).map((name, i) => {
                    const s = film?.stages.find((y) => y.name === name)
                    const gate = film ? gateOf(film, name) : null
                    const isNext = film?.next?.name === name
                    const light = s ? lightOf(s, isNext) : "grey"
                    return (
                      <li key={name}>
                        <Row active={isNext} disabled={!film} onClick={() => onStage(name)} className="h-9 items-center gap-2.5">
                          <span dir="ltr" className="w-5 shrink-0 text-xs tabular-nums text-muted-foreground">
                            {String(s?.n ?? i + 1).padStart(2, "0")}
                          </span>
                          <span className={cn("min-w-0 flex-1 truncate text-start text-sm capitalize", isNext && "font-medium")}>
                            <bdi dir="ltr">{name}</bdi>
                          </span>
                          <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                            <span>
                              {s ? (s.variants ? `${s.variants.done}/${s.variants.total} ${t(copy.variants)}` : s.done ? t(copy.done) : t(copy.todo)) : ""}
                              {gate && (
                                <>
                                  {" · "}
                                  <bdi>{gate.name}</bdi> {gate.signed ? "✔" : "○"}
                                </>
                              )}
                            </span>
                            {s?.locked && <LockIcon role="img" aria-label={t(copy.locked)} className="size-3" />}
                            <span role="img" aria-label={t(copy[light])} className={cn("size-2 rounded-full", LIGHT[light])} />
                          </span>
                        </Row>
                      </li>
                    )
                  })}
                </ul>
                </>
              ) : x.source ? (
                <ul className="flex flex-col divide-y divide-foreground/10 font-sans">
                  <li>
                    <Row
                      active={id === null}
                      onClick={() => {
                        chosenNew.current = true
                        setId(null)
                      }}
                      className="items-center gap-2.5 py-1.5"
                    >
                      <PlusIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                      <span className="flex min-w-0 flex-1 flex-col text-start">
                        <span className={cn("truncate text-sm", id === null && "font-medium")}>{t(copy.newFilm)}</span>
                        <span className="truncate text-xs text-muted-foreground">{t(copy.newFilmHint)}</span>
                      </span>
                      {id === null && <CheckIcon aria-hidden className="size-3.5 shrink-0" />}
                    </Row>
                  </li>
                  {films.map((f) => {
                    const on = f.id === id
                    const done = on && film ? film.stages.filter((s) => s.done).length : null
                    const total = film?.stages.length ?? 0
                    return (
                      <li key={f.id}>
                        <Row
                          active={on}
                          onClick={() => {
                            chosenNew.current = false
                            setId(f.id)
                          }}
                          className="items-center gap-2.5 py-1.5"
                        >
                          <span className="flex min-w-0 flex-1 flex-col gap-1 text-start">
                            <span className={cn("truncate text-start text-sm", on && "font-medium")}>
                              <bdi dir="ltr">{f.slug}</bdi>
                            </span>
                            <span className="truncate text-start text-xs text-muted-foreground">
                              <bdi dir="ltr">{f.version}
                              {" · "}
                              {on && done !== null && film ? `${done}/${total} · ${film.next ? film.next.name : t(copy.done)}` : f.next ?? ""}</bdi>
                            </span>
                            {on && done !== null && total > 0 && (
                              <span aria-hidden className="h-1 w-full overflow-hidden rounded-full bg-muted">
                                <span className="block h-full rounded-full bg-foreground" style={{ width: `${Math.round((done / total) * 100)}%` }} />
                              </span>
                            )}
                          </span>
                          {on && <CheckIcon aria-hidden className="size-3.5 shrink-0" />}
                        </Row>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <div className="space-y-2.5 font-sans">
                  {x.groups.map((g) => (
                    <div key={g.key} className="flex items-center gap-3">
                      <span className="w-20 shrink-0 text-xs text-muted-foreground">{l(g.label)}</span>
                      <div className="flex flex-wrap gap-1.5">
                        {visibleOptions(g, !!id).map((o) => (
                          <button
                            key={o.value}
                            type="button"
                            aria-pressed={picks[g.key] === o.value}
                            title={o.hint ? l(o.hint) : undefined}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => choose(g, o.value)}
                            className={cn(
                              "rounded-full px-3 py-1 text-sm transition-colors duration-150",
                              picks[g.key] === o.value ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground",
                            )}
                          >
                            <bdi>{l(o.label)}</bdi>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </TabsContent>
          ))}
        </Tabs>
      </div>
    </div>
  )
}

function readSaved(key: string): Record<string, string> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key) ?? "null")
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, string>) : {}
  } catch {
    return {}
  }
}

function writeSaved(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {}
}

const LIGHT: Record<Light, string> = {
  green: "bg-emerald-500",
  orange: "bg-orange-500",
  red: "bg-red-500",
  grey: "bg-foreground/20",
}

/** One full-width row button of a list (the Sales lists' way); the active row scrolls into view inside its own tab, never the page. */
function Row({
  active,
  disabled,
  onClick,
  className,
  children,
}: {
  active?: boolean
  disabled?: boolean
  onClick: () => void
  className?: string
  children: React.ReactNode
}) {
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const el = ref.current
    const box = el?.closest<HTMLElement>("[role=tabpanel]")
    if (!active || !el || !box) return
    const a = el.getBoundingClientRect()
    const b = box.getBoundingClientRect()
    if (a.top < b.top) box.scrollTop += a.top - b.top
    else if (a.bottom > b.bottom) box.scrollTop += a.bottom - b.bottom
  }, [active])
  return (
    <button
      ref={ref}
      type="button"
      aria-pressed={active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex w-full min-w-0 text-start transition-colors duration-150 hover:bg-foreground/[0.04]",
        disabled && "pointer-events-none opacity-40",
        className,
      )}
    >
      {children}
    </button>
  )
}
