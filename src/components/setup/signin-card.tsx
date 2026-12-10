"use client"

// setup — "Sign in" on the seat cards: Kun fills the login from the Keychain (brainstorm `web_signin`), one seat at a time.
import { useCallback, useRef, useState } from "react"

import { webSignin } from "../brainstorm/actions"
import { quiet } from "./parts"
import { resultText, signinCopy, signinSeat } from "./signin"
import type { StepView } from "./types"

/** A step Kun can try to sign in: a seat's `signin` step that is not passing. */
export const canSignIn = (s: StepView): boolean => signinSeat(s.id) !== null && (s.status === "fail" || s.status === "blocked" || s.status === "human")

/** Sequential sign-ins with the line each seat ended on. `after` runs once the batch is over (a re-read of the steps). */
export function useSeatSignin(isAr: boolean, after: () => Promise<unknown> | void) {
  const [working, setWorking] = useState<string | null>(null)
  const [lines, setLines] = useState<Record<string, string>>({})
  const busy = useRef(false)

  const signIn = useCallback(
    async (stepIds: string[]) => {
      if (busy.current) return
      busy.current = true
      try {
        for (const stepId of stepIds) {
          const seat = signinSeat(stepId)
          if (!seat) continue
          setWorking(stepId)
          setLines((l) => ({ ...l, [stepId]: isAr ? signinCopy.working.ar : signinCopy.working.en }))
          const r = await webSignin(seat).catch(() => ({ id: seat, ok: false, reason: "unknown" }))
          setLines((l) => ({ ...l, [stepId]: resultText(r, isAr) }))
        }
      } finally {
        setWorking(null)
        busy.current = false
        await after()
      }
    },
    [isAr, after],
  )

  return { working, lines, signIn }
}

export function SignInButton({ label, disabled, onClick }: { label: string; disabled: boolean; onClick: () => void }) {
  return (
    <button className={quiet} disabled={disabled} onClick={onClick}>
      {label}
    </button>
  )
}

export const signInLabel = (isAr: boolean) => (isAr ? signinCopy.signIn.ar : signinCopy.signIn.en)
export const signInAllLabel = (isAr: boolean) => (isAr ? signinCopy.signInAll.ar : signinCopy.signInAll.en)
