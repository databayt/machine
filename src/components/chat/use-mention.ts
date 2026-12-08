"use client"

// chat — what the "@" menu reads while a tag is typed: the paths the query completes to (about 80 ms after the last key,
// late answers dropped) and the media library (read once, when the menu first opens). Nothing outside the app.
import { useEffect, useRef, useState } from "react"

import { completePaths } from "../files/actions"
import { mediaLibrary } from "../media/actions"
import type { MediaItem } from "../media/types"
import type { MentionContext, PathMatch } from "./mention-pure"

export function useMention(ctx: MentionContext | null, base: string | null, enabled: boolean): { files: PathMatch[] | null; assets: MediaItem[] | null } {
  const [files, setFiles] = useState<{ q: string; list: PathMatch[] } | null>(null)
  const [assets, setAssets] = useState<{ base: string; list: MediaItem[] } | null>(null)
  const loaded = useRef<string | null>(null)
  const seq = useRef(0)
  const open = enabled && !!ctx
  const q = ctx?.fragment ?? ""

  useEffect(() => {
    if (!open) return;
    const n = ++seq.current
    const h = setTimeout(() => {
      completePaths(q, base)
        .then((list) => n === seq.current && setFiles({ q, list }))
        .catch(() => n === seq.current && setFiles({ q, list: [] }))
    }, 80)
    return () => clearTimeout(h)
  }, [open, q, base])

  // The library, the first time the menu opens for this repo (the shell caches it); unreadable or empty: no Assets group.
  useEffect(() => {
    if (!open || !base || loaded.current === base) return
    loaded.current = base
    mediaLibrary(base)
      .then((list) => loaded.current === base && setAssets({ base, list }))
      .catch(() => loaded.current === base && setAssets({ base, list: [] }))
  }, [open, base])

  // A stale answer is never shown for another query, nor one repo's assets for another.
  return { files: open && files?.q === q ? files.list : null, assets: open && assets?.base === base ? assets.list : null }
}
