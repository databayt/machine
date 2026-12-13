"use client"

import { useEffect, useMemo, useState } from "react"

import type { T } from "../support/parts"
import { filmData, loadNetwork, loadReady } from "./actions"
import { copy } from "./config"
import type { Film } from "./film"
import { NetworkMap } from "./network-map"
import { type Graph, brandOfRepo, inProgress, lightUp } from "./network-pure"
import type { FilmSummary } from "./types"

/** How many other films in progress are read in full (one `produce status` each); the rest are lit from the list. */
const MORE = 4

/**
 * The Network tab: the repo's brand, its lanes, the 14 stages and the tools, lit by the films on the line (see
 * `network-pure.ts`). A lane tap shows its route and composes nothing; a stage tap is the Stages tab's `onStage`.
 */
export function NetworkTab({
  isAr,
  repo,
  t,
  films,
  id,
  film,
  busy,
  open,
  onStage,
}: {
  isAr: boolean
  repo: string
  t: T
  films: FilmSummary[]
  /** The selected film and its status. */
  id: string | null
  film: Film | null
  busy: boolean
  /** The stage the chat has open (with its film): a busy run pulses it. */
  open: { film: string; stage: string } | null
  onStage: (stage: string) => void
}) {
  const [graph, setGraph] = useState<Graph | null | undefined>(undefined)
  const [ready, setReady] = useState<Record<string, boolean> | null>(null)
  const [read, setRead] = useState<Record<string, Film | null>>({})
  const [picked, setPicked] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    void loadNetwork().then((g) => live && setGraph(g))
    void loadReady().then((r) => live && setReady(r))
    return () => {
      live = false
    }
  }, [])

  // The other films in progress, read in full once each (a run ending reads the list again, and the new film is read then).
  useEffect(() => {
    if (busy) return
    let live = true
    for (const f of films.filter((x) => inProgress(x) && x.id !== id && !(x.id in read)).slice(0, MORE))
      void filmData(f.id).then((d) => live && setRead((r) => ({ ...r, [f.id]: d?.film ?? null })))
    return () => {
      live = false
    }
  }, [films, id, busy, read])

  useEffect(() => setPicked(null), [repo])

  const lit = useMemo(
    () => (graph ? lightUp({ graph, repo, films, films_status: { ...read, ...(id && film ? { [id]: film } : {}) }, selected: id, ready, busy, open, picked }) : null),
    [graph, repo, films, read, id, film, ready, busy, open, picked],
  )

  if (graph === undefined) return <p className="font-sans text-xs text-muted-foreground">{t(copy.loadingNetwork)}</p>
  if (!graph) return <p className="font-sans text-xs text-muted-foreground">{t(copy.noNetwork)}</p>
  if (!lit) return <p className="font-sans text-xs text-muted-foreground">{brandOfRepo(graph, repo) ? t(copy.noNetwork) : t(copy.noLineBrand)}</p>
  return (
    <div className="space-y-1.5">
      <p className="font-sans text-xs text-muted-foreground">{t(copy.mapHint)}</p>
      <NetworkMap lit={lit} isAr={isAr} t={t} canStage={!!id} onStage={onStage} onLane={(l) => setPicked((cur) => (cur === l ? null : l))} />
    </div>
  )
}
