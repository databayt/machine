"use client"

// setup — one errand to Abdout from a "Your turn" card: ask, pick an open one up after a restart, and poll it
// until it is done or refused.
import { useEffect, useReducer } from "react"

import { hasMachineToken, registerMachine, requestCreate, requestsMine } from "../network/actions"
import { REQUEST_EVERY_MS, findRequest, openRequestFor, reduceRequest, requestIdle, type RequestState } from "./concierge-pure"

export function useErrand(want: { type: string; workspace: string | null } | null, onDone: () => void): { req: RequestState; ask: () => Promise<void>; retry: () => void } {
  const [req, dispatch] = useReducer(reduceRequest, requestIdle)

  useEffect(() => {
    // After a restart the errand may already be out: pick it up instead of asking twice.
    if (!want) return
    let live = true
    requestsMine()
      .then((list) => {
        const open = openRequestFor(list, want)
        if (live && open) dispatch({ t: "seen", request: open })
      })
      .catch(() => {})
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want?.type, want?.workspace])

  const reqId = req.id
  const reqPhase = req.phase
  useEffect(() => {
    if (reqPhase !== "waiting") return
    const timer = setInterval(() => {
      requestsMine()
        .then((list) => {
          const seen = findRequest(list, reqId)
          dispatch({ t: "seen", request: seen })
          if (seen?.status === "done") onDone()
        })
        .catch(() => {})
    }, REQUEST_EVERY_MS)
    return () => clearInterval(timer)
  }, [reqPhase, reqId, onDone])

  const ask = async () => {
    if (!want) return
    dispatch({ t: "ask" })
    try {
      // The invitation goes to the login this computer registers with, which is the GitHub one.
      if (want.type === "github.invite" && !(await hasMachineToken())) await registerMachine().catch(() => null)
      dispatch({ t: "seen", request: await requestCreate(want.type, want.workspace) })
    } catch (e) {
      dispatch({ t: "error", message: String(e) })
    }
  }

  return { req, ask, retry: () => dispatch({ t: "retry" }) }
}
