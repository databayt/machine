"use client"

// sales — a lane's loop switch: the outreach loop config read once, and one change at a time written on top of the version that was read.
// A 409 reads it again and says so; a refusal says its reason in a plain sentence; nothing is changed on a failure.
import { useCallback, useEffect, useRef, useState } from "react"

import { loopConfigGet, loopConfigPut } from "../docs/loop-config"
import { type LoopDoc, currentOf, withControl } from "../docs/loop-switches-pure"
import { useInMachine } from "../shell/content"
import { type Refusal, refusalOf } from "./control-pure"

export function useLoopSwitch() {
  const inApp = useInMachine()
  const [doc, setDoc] = useState<LoopDoc | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  const [saved, setSaved] = useState(false)
  const live = useRef(true)
  useEffect(() => {
    live.current = true
    if (inApp !== true) return
    loopConfigGet("outreach")
      .then((d) => live.current && (d ? setDoc(d) : setFailed(true)))
      .catch(() => live.current && setFailed(true))
    return () => void (live.current = false)
  }, [inApp])

  /** Turns a network on or off, or sets the daily limit, and saves it. */
  const change = useCallback(
    async (key: "networks" | "num:dailyCap", value: boolean | number, at?: { brand: string; channel: string }) => {
      if (!doc) return
      const next = withControl(doc.config, key, value, at)
      if (next === doc.config) return setRefusal("other")
      setBusy(true)
      setRefusal(null)
      setSaved(false)
      try {
        const out = await loopConfigPut("outreach", doc.version, next)
        if (live.current && out) (setDoc(out), setSaved(true))
      } catch (e) {
        if (!live.current) return
        const why = refusalOf(e)
        if (why === "changed") {
          const fresh = currentOf(e) ?? (await loopConfigGet("outreach").catch(() => null))
          if (fresh) setDoc(fresh)
        }
        setRefusal(why)
      } finally {
        if (live.current) setBusy(false)
      }
    },
    [doc],
  )
  return { doc, failed, busy, refusal, saved, change, loading: doc === null && !failed }
}
