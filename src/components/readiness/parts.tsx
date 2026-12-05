"use client"

// readiness — small pieces the three install screens share.
import { useState, type ReactNode } from "react"

import { useTerminalFix } from "../terminal/use-fix"
import { readinessBootstrap } from "./actions"
import { copy, needsBootstrap, statusMark, statusWord, tone } from "./config"
import type { StepStatus } from "./types"

export const button =
  "inline-flex h-9 items-center rounded-full bg-foreground px-4 text-sm font-medium text-background transition-colors hover:bg-foreground/90 disabled:opacity-50"
export const quiet =
  "inline-flex h-9 items-center rounded-full bg-muted px-4 text-sm font-medium transition-colors hover:bg-muted/70 disabled:opacity-50"

export function Mark({ status }: { status: StepStatus }) {
  return (
    <span className={`w-5 shrink-0 text-center font-semibold ${tone(status)}`} aria-hidden>
      {statusMark[status]}
    </span>
  )
}

export const word = (status: StepStatus, isAr: boolean) => (isAr ? statusWord[status].ar : statusWord[status].en)

/** One quiet card with a sentence, used for "nothing here" and the like. */
export function Quiet({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl bg-background p-4 text-sm text-muted-foreground">{children}</p>
}

/**
 * "Set up this computer": runs the keystone installer in the app's own Terminal tab. `onStarted` fires once it
 * started, so a screen can start waiting for kun to appear. `command` (the tab could not open) is shown to paste.
 */
export function SetupButton({ isAr, onStarted }: { isAr: boolean; onStarted?: () => void }) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [command, setCommand] = useState<string | null>(null)
  const openFix = useTerminalFix()
  const click = async () => {
    setBusy(true)
    setNote(null)
    try {
      const out = await readinessBootstrap()
      // The line runs in the app's own Terminal tab; the page asks for it by name, never by text.
      try {
        if (out.command) await openFix("bootstrap")
      } catch (e) {
        setCommand(out.command)
        throw e
      }
      setNote(isAr ? copy.setUpOpened.ar : copy.setUpOpened.en)
      onStarted?.()
    } catch (e) {
      setNote(String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-col items-start gap-2">
      <button className={button} disabled={busy} onClick={click}>
        {isAr ? copy.setUp.ar : copy.setUp.en}
      </button>
      {note && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{note}</p>}
      {command && (
        <pre className="max-w-full overflow-auto rounded-xl bg-muted p-3 font-mono text-xs" dir="ltr">
          {command}
        </pre>
      )}
    </div>
  )
}

/** The error and notice lines every screen shows; a run that failed for want of kun or node offers the setup button. */
export function Messages({ error, notice, isAr = false }: { error: string | null; notice: string | null; isAr?: boolean }) {
  return (
    <>
      {error && <p className="whitespace-pre-wrap text-sm text-destructive">{error}</p>}
      {needsBootstrap(error) && <SetupButton isAr={isAr} />}
      {notice && <p className="text-sm text-muted-foreground">{notice}</p>}
    </>
  )
}

/** A mono pane that scrolls inside itself. */
export function LogPane({ lines }: { lines: string[] }) {
  if (lines.length === 0) return null
  return (
    <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-2xl bg-background p-4 font-mono text-xs text-muted-foreground" dir="ltr">
      {lines.join("\n")}
    </pre>
  )
}
