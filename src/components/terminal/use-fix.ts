"use client"

// terminal — one hook for every screen whose fix is a command line. The page names the fix; Rust looks
// the line up, types it into a new session of the app's own Terminal and makes that session the active
// one. Then this goes to the Terminal tab, as the chat's "Continue in…" does. No other app's window opens.
import { useParams, useRouter } from "next/navigation"
import { useCallback } from "react"

import { terminalRunFix, type FixKind } from "./actions"

/** `open(kind, id)` runs the fix in the Terminal tab and navigates there; it rejects with Rust's reason. */
export function useTerminalFix(): (kind: FixKind, id?: string) => Promise<string> {
  const router = useRouter()
  const params = useParams<{ lang?: string }>()
  const lang = params?.lang === "en" ? "en" : "ar"
  return useCallback(
    async (kind, id) => {
      const session = await terminalRunFix(kind, id)
      router.push(`/${lang}/terminal/`)
      return session
    },
    [router, lang],
  )
}
