"use client"

// social — the Ads tab's data: kun's ads and limits, read on open, and one change at a time asked of kun, then read again. A refusal is kun's own sentence.
import { useCallback, useState } from "react"

import { socialAds, socialAdsOp } from "./actions"
import { DEFAULT_LIMITS, limitsOf } from "./ads-pure"
import { errorText } from "./pure"
import type { AdOp, AdsRead } from "./types"
import { useLoad } from "./use-social"

const EMPTY: AdsRead = { ads: [], limits: DEFAULT_LIMITS }

export function useAds(enabled: boolean) {
  const read = useLoad<AdsRead>(socialAds, EMPTY, enabled)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [refusal, setRefusal] = useState<{ id: string; text: string } | null>(null)
  const { reload } = read

  /** One change to ad `id` (its row is busy meanwhile); resolves true when kun did it, and the list is read again either way. */
  const run = useCallback(
    async (id: string, op: AdOp): Promise<boolean> => {
      setBusyId(id)
      setRefusal(null)
      try {
        await socialAdsOp(op)
        return true
      } catch (e) {
        setRefusal({ id, text: errorText(e) })
        return false
      } finally {
        await reload()
        setBusyId(null)
      }
    },
    [reload],
  )

  return { ads: read.data.ads, limits: limitsOf(read.data.limits), loaded: read.loaded, error: read.error, busyId, refusal, run, reload }
}
