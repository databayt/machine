"use client"

// The list's reading: what the middle pane shows for one folder set, and why there is nothing to show.
// Two effects feed it: the disk copy of the first page (instant), then the fresh answer from the servers.
import { useEffect, useState } from "react"

import { tr } from "../chat/config"
import { mailList, mailMerge } from "./actions"
import { copy } from "./config"
import type { Source } from "./list"
import { diskPage, getList, type ListSnap, listKey, putCounts, putFolders, putList } from "./memo"
import type { MailPage } from "./types"
import { errorText } from "./words"

/** How many pages of each source a filtered list reads at once. */
const FILTER_PAGES = [0, 1, 2, 3]

export function useListData(sources: Source[], query: string, page: number, filtered: boolean, isAr: boolean, tick: number): { data: ListSnap | null; error: string | null } {
  const t = tr(isAr)
  const [fresh, setFresh] = useState<{ k: string; snap: ListSnap } | null>(null)
  const [error, setError] = useState<string | null>(null)

  // What shows now: this key's answer from this render, else the last one this session read for it (instant), else the disk copy
  // below, else nothing (the skeleton, after 150 ms).
  const k = listKey(sources, query, page, filtered)
  const [disk, setDisk] = useState<{ k: string; snap: ListSnap } | null>(null)
  const data: ListSnap | null = (fresh?.k === k ? fresh.snap : null) ?? getList(k) ?? (disk?.k === k ? disk.snap : null)


  // The disk copy of the first page (rust's `mailCached`), per source, merged as the fresh pages are.
  useEffect(() => {
    if (sources.length === 0 || query || filtered || page !== 0 || getList(k)) return
    let live = true
    void Promise.all(sources.map((s) => diskPage(s.address, s.folder).then((d) => (d ? { ...s, page: d.page, d } : null)))).then(async (all) => {
      const ok = all.flatMap((r) => (r ? [r] : []))
      if (!live || ok.length === 0) return
      for (const r of ok) {
        if (r.d.folders?.length) putFolders(r.address, r.d.folders)
        if (r.d.counts) putCounts(r.address, r.d.counts)
      }
      const merged = await mailMerge(
        ok.map(({ address, folder, page: pg }) => ({
          address,
          folder,
          page: pg,
        })),
      ).catch(() => null)
      if (live && merged && !getList(k))
        setDisk({
          k,
          snap: { hasMore: merged.hasMore, threads: merged.threads },
        })
    })
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k])

  // The fresh answer replaces the shown one in place: same keys, so the scroll and the open row stay put.
  useEffect(() => {
    if (sources.length === 0) return
    let live = true
    setError(null)
    const pages = filtered ? FILTER_PAGES : [page]
    void Promise.allSettled(
      sources.flatMap((s) =>
        pages.map((p) =>
          mailList(s.address, s.folder, p, query).then((pg: MailPage) => ({
            ...s,
            page: pg,
          })),
        ),
      ),
    ).then(async (all) => {
      if (!live) return
      const ok = all.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []))
      if (ok.length === 0) {
        const bad = all.find((r) => r.status === "rejected")
        // A copy already on screen stays; the error shows only where there is nothing else.
        if (!getList(k)) setError(t(bad && bad.status === "rejected" ? errorText(bad.reason) : copy.errors.failed))
        return
      }
      // Rust puts the pages in order and groups them into conversations.
      const merged = await mailMerge(ok).catch(() => null)
      if (!live) return
      if (!merged) {
        if (!getList(k)) setError(t(copy.errors.failed))
        return
      }
      const snap = {
        hasMore: filtered ? false : merged.hasMore,
        threads: merged.threads,
      }
      putList(k, snap)
      setFresh({ k, snap })
    })
    return () => {
      live = false
    }
    // `sources` is read through its key; `t` changes only with the language, which re-renders the page anyway.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k, tick])

  return { data, error }
}
