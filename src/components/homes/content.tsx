"use client"

// homes — Mkan's three tabs: Homes (photos), TikTok (today's posts) and Jobs. Everything is read from kun's
// `mkan.mjs`; every write runs on a click only.
import { useCallback, useEffect, useState } from "react"

import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { ErrorLine, Muted, Pill } from "../support/parts"
import { act, loadBoard } from "./actions"
import { copy } from "./config"
import { JobsView } from "./jobs"
import type { Doing } from "./parts"
import { PhotosView } from "./photos"
import { PostsView } from "./posts"
import { type HomesView, refreshMs } from "./pure"
import type { Board } from "./types"

/** The last list read, so a tab opened again draws at once while it is read anew. */
let kept: Board | null = null
/** How long after an action the list keeps being read, for what was started in the background to show. */
const FOLLOW_MS = 90_000

export function HomesPanel({ view, lang }: { view: HomesView; lang: Locale }): React.JSX.Element {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const [board, setBoard] = useState<Board | null>(kept)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [acted, setActed] = useState(0)

  const load = useCallback(async () => {
    try {
      kept = await loadBoard()
      setBoard(kept)
      setError(null)
    } catch (e) {
      setError(String(e))
    }
  }, [])
  useEffect(() => void load(), [load])

  const running = board?.photos?.running === true
  useEffect(() => {
    const ms = refreshMs(running, acted > 0)
    if (ms === null) return
    const timer = setInterval(() => void load(), ms)
    return () => clearInterval(timer)
  }, [running, acted, load])
  useEffect(() => {
    if (!acted) return
    const timer = setTimeout(() => setActed(0), FOLLOW_MS)
    return () => clearTimeout(timer)
  }, [acted])

  const doing: Doing = (verb, target) => {
    setBusy(true)
    void (async () => {
      try {
        await act(verb, target)
        setActed(Date.now())
        await load()
      } catch (e) {
        setError(String(e))
      } finally {
        setBusy(false)
      }
    })()
  }

  if (!board)
    return error ? (
      <div className="flex flex-col items-start gap-2">
        <Muted>{t(copy.failed)}</Muted>
        <ErrorLine error={error} />
        <Pill onClick={() => void load()}>{t(copy.retry)}</Pill>
      </div>
    ) : (
      <Muted>{t(copy.loading)}</Muted>
    )

  const failed = view === "homes" ? board.photosError : view === "posts" ? board.postsError : board.jobsError
  const shared = { isAr, t, busy, doing }
  return (
    <div className="flex flex-col gap-2 font-sans">
      <ErrorLine error={error ?? failed} />
      {view === "homes" && board.photos ? <PhotosView photos={board.photos} {...shared} /> : null}
      {view === "posts" && board.posts ? <PostsView posts={board.posts} {...shared} /> : null}
      {view === "jobs" ? <JobsView jobs={board.jobs} {...shared} /> : null}
    </div>
  )
}
