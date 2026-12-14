"use client"

// setup — the GitHub parts of a "Your turn" card: the account question with its one-time code, and accepting the
// databayt invitation. The sign-in (and a sign-up) happens on GitHub's page inside the app.
import { useState } from "react"

import { openExternal } from "../brainstorm/actions"
import { conciergeGithubAccept, conciergeGithubStart } from "./actions"
import { githubCopy } from "./chat-config"
import { button, quiet } from "./parts"

type Text = { en: string; ar: string }

/** "Do you have an account?" Either answer gets a code from GitHub, then opens the page that takes it. */
export function GithubAccount({ isAr, busy, opened, open }: { isAr: boolean; busy: boolean; opened: boolean; open: () => Promise<void> }): React.JSX.Element {
  const t = (k: Text) => (isAr ? k.ar : k.en)
  const [code, setCode] = useState("")
  const [isNew, setNew] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [error, setError] = useState("")

  const go = async (fresh: boolean) => {
    setNew(fresh)
    setWaiting(true)
    setError("")
    try {
      setCode(await conciergeGithubStart())
      await open()
    } catch (e) {
      setError(String(e))
    } finally {
      setWaiting(false)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {/* With the page open only the code matters: the card stays short enough to leave the chat in sight. */}
      {!opened && (
        <>
          <p className="text-sm font-medium">{t(githubCopy.question)}</p>
          <div className="flex flex-wrap gap-2">
            <button className={button} disabled={busy || waiting} onClick={() => void go(false)}>
              {t(githubCopy.have)}
            </button>
            <button className={quiet} disabled={busy || waiting} onClick={() => void go(true)}>
              {t(githubCopy.none)}
            </button>
          </div>
        </>
      )}
      {isNew && <p className="text-sm text-muted-foreground">{t(githubCopy.create)}</p>}
      {waiting && <p className="text-sm text-muted-foreground">{t(githubCopy.starting)}</p>}
      {code && (
        <p className="text-sm text-muted-foreground">
          {t(githubCopy.code)}:{" "}
          <span dir="ltr" className="select-all font-mono text-lg font-semibold tracking-widest text-foreground">
            {code}
          </span>
        </p>
      )}
      {error && (
        <p className="text-sm text-destructive" dir="auto">
          {error}
        </p>
      )}
    </div>
  )
}

/** Accepts the pending invitation with the GitHub sign-in this computer holds; no page, no email. */
export function AcceptInvite({ isAr, onDone }: { isAr: boolean; onDone: () => void }): React.JSX.Element {
  const t = (k: Text) => (isAr ? k.ar : k.en)
  const [phase, setPhase] = useState<"idle" | "busy" | "failed">("idle")
  const [reason, setReason] = useState("")

  const accept = async () => {
    setPhase("busy")
    try {
      await conciergeGithubAccept()
      setPhase("idle")
      onDone()
    } catch (e) {
      setReason(String(e))
      setPhase("failed")
    }
  }

  return (
    <>
      <button className={quiet} disabled={phase === "busy"} onClick={() => void accept()}>
        {t(phase === "busy" ? githubCopy.accepting : githubCopy.accept)}
      </button>
      {phase === "failed" && (
        <p className="basis-full text-sm text-muted-foreground">
          {t(githubCopy.noInvite)} <span dir="ltr">({reason})</span>{" "}
          <button className="underline underline-offset-4" onClick={() => void openExternal("https://github.com/orgs/databayt/invitation")}>
            {t(githubCopy.invitePage)}
          </button>
        </p>
      )}
    </>
  )
}
