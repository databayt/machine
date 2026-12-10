"use client"

// gear — what the gear does for Marketing's Social tabs: starts their code and the Queue's reads early, makes the Post tab's brand
// the repo's, and obeys the Queue's "open the Post tab with these picks" (its Edit). Kept out of panel.tsx, which stays under 300 lines.
import { useEffect } from "react"

import { brandForRepo } from "../social/brand-pick"
import { useGearSourceRequests, warmSocial } from "../social/gear-bridge"
import { socialViewOfSource } from "../social/pure"
import { type SettingsDoc, tabForSource } from "./pure"

export function useSocialPicks({ doc, repo, saved, save, onTab }: { doc: SettingsDoc; repo: string; saved: Record<string, string>; save: (next: Record<string, string>) => void; onTab: (id: string) => void }) {
  // The code and the Queue's reads start now, so the tab opens with posts on the first paint.
  const hasSocial = doc.tabs.some((x) => socialViewOfSource(x.source))
  useEffect(() => {
    if (hasSocial) warmSocial()
  }, [hasSocial])
  // The Post tab's brand is the repo (the select in the footer), not a pick of its own.
  const brandGroup = doc.tabs.flatMap((x) => x.groups).find((g) => g.key === "brand")
  const brandPick = brandGroup ? brandForRepo(brandGroup.options, repo) : null
  useEffect(() => {
    if (brandGroup && brandPick && saved[brandGroup.key] !== brandPick) save({ ...saved, [brandGroup.key]: brandPick })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `save` is a fresh closure each render; its inputs are `saved` and the store key
  }, [brandGroup, brandPick, saved])
  // The Queue's Edit asks for the Post tab with its picks set (brand, platform, type).
  useGearSourceRequests((r) => {
    const next = tabForSource(doc, r.source)
    if (next) onTab(next.id)
    const groups = doc.tabs.flatMap((x) => x.groups)
    const set = Object.entries(r.picks ?? {}).filter(([k, v]) => groups.some((g) => g.key === k && g.options.some((o) => o.value === v)))
    if (set.length) save({ ...saved, ...Object.fromEntries(set) })
  })
}
