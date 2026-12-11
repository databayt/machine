"use client"

// contacts — the add and remove dialogs.
import { useState } from "react"

import type { Locale } from "@/components/local/config"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"

import { tr } from "../chat/config"
import { contactsAdd, contactsRemove } from "./actions"
import { copy } from "./config"
import { errorText } from "./pure"
import type { Contact } from "./types"

export function AddDialog({ lang, address, onClose, onDone }: { lang: Locale; address: string; onClose: () => void; onDone: () => void }) {
  const t = tr(lang === "ar")
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  async function save() {
    setBusy(true)
    setError(null)
    try {
      await contactsAdd(address, name.trim(), email.trim())
      onDone()
    } catch (e) {
      setError(e)
      setBusy(false)
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent dir={lang === "ar" ? "rtl" : "ltr"}>
        <DialogTitle className="text-base">{t(copy.newContact)}</DialogTitle>
        <DialogDescription className="sr-only">{t(copy.newContact)}</DialogDescription>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (!busy && email.trim()) void save()
          }}
        >
          <Input value={name} onChange={(e) => setName(e.target.value)} dir="auto" aria-label={t(copy.name)} placeholder={t(copy.name)} autoComplete="off" autoFocus />
          <Input value={email} onChange={(e) => setEmail(e.target.value)} dir="ltr" type="email" aria-label={t(copy.email)} placeholder={t(copy.email)} autoComplete="off" spellCheck={false} />
          {error !== null && (
            <p role="alert" className="text-destructive text-sm" dir="auto">
              {t(errorText(error))}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
              {t(copy.cancel)}
            </Button>
            <Button type="submit" disabled={busy || !email.trim()}>
              {t(busy ? copy.saving : copy.save)}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function RemoveDialog({ lang, contact, onClose, onDone }: { lang: Locale; contact: Contact; onClose: () => void; onDone: () => void }) {
  const t = tr(lang === "ar")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  async function run() {
    setBusy(true)
    setError(null)
    try {
      await contactsRemove(contact)
      onDone()
    } catch (e) {
      setError(e)
      setBusy(false)
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent dir={lang === "ar" ? "rtl" : "ltr"}>
        <DialogTitle className="text-base" dir="auto">
          {contact.name || contact.emails[0]}
        </DialogTitle>
        <DialogDescription>{t(copy.confirmRemove)}</DialogDescription>
        {error !== null && (
          <p role="alert" className="text-destructive text-sm" dir="auto">
            {t(errorText(error))}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {t(copy.cancel)}
          </Button>
          <Button variant="destructive" onClick={() => void run()} disabled={busy}>
            {t(busy ? copy.removing : copy.yes)}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
