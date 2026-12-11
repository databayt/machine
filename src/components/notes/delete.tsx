"use client"

// notes — the delete icon and its one confirmation, the dialog the calendar uses.
import { useState } from "react"
import { Trash2Icon } from "lucide-react"

import type { Locale } from "@/components/local/config"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"

import { tr } from "../chat/config"
import { notesRemove } from "./actions"
import { copy } from "./config"
import { errorText } from "./pure"

/** Disabled while `path` is null (no note open). */
export function DeleteButton({ lang, path, onDone }: { lang: Locale; path: string | null; onDone: () => void }) {
  const t = tr(lang === "ar")
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  async function run() {
    if (!path) return
    setBusy(true)
    setError(null)
    try {
      await notesRemove(path)
      setAsking(false)
      onDone()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Button size="icon-sm" variant="ghost" disabled={!path} aria-label={t(copy.deleteNote)} title={t(copy.deleteNote)} onClick={() => setAsking(true)}>
        <Trash2Icon strokeWidth={1.75} />
      </Button>
      {asking && (
        <Dialog open onOpenChange={(open) => !open && !busy && setAsking(false)}>
          <DialogContent dir={lang === "ar" ? "rtl" : "ltr"}>
            <DialogTitle className="text-base">{t(copy.deleteNote)}</DialogTitle>
            <DialogDescription>{t(copy.confirmDelete)}</DialogDescription>
            {error !== null && (
              <p role="alert" className="text-destructive text-sm" dir="auto">
                {t(errorText(error))}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setAsking(false)} disabled={busy}>
                {t(copy.cancel)}
              </Button>
              <Button variant="destructive" onClick={() => void run()} disabled={busy}>
                {t(busy ? copy.deleting : copy.yes)}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}
