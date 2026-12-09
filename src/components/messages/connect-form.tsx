"use client"

// The small form that connects a mailbox: the password is checked with the mail server and kept in the OS store; it never
// comes back to this page.
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

import { tr } from "../chat/config"
import { mailConnect } from "./actions"
import { copy } from "./config"
import { refreshMail } from "./unread"
import { errorCode, errorText } from "./words"

export function ConnectForm({ address, isAr, onDone }: { address: string; isAr: boolean; onDone: () => void }) {
  const t = tr(isAr)
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!password || busy) return
    setBusy(true)
    setError(null)
    try {
      await mailConnect(address, password)
      setPassword("")
      refreshMail()
      onDone()
    } catch (err) {
      setError(t(errorText(err)))
      if (errorCode(err) !== "bad_password") setPassword("")
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex max-w-md flex-col gap-3">
      <p className="text-muted-foreground text-sm">{t(copy.connectLead)}</p>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium" dir="ltr">
          {address}
        </span>
        <Input
          type="password"
          autoComplete="off"
          spellCheck={false}
          dir="ltr"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={t(copy.password)}
          aria-label={t(copy.password)}
        />
      </label>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <Button type="submit" disabled={!password || busy} className="self-start">
        {busy ? t(copy.connecting) : t(copy.connect)}
      </Button>
    </form>
  )
}
