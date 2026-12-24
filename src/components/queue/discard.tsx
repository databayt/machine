"use client"

// queue — the one question before unsaved words are dropped.
import type { Locale } from "@/components/local/config"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"

import { tr } from "../chat/config"
import { copy } from "./config"

export function DiscardDialog({ lang, onKeep, onDiscard }: { lang: Locale; onKeep: () => void; onDiscard: () => void }) {
  const t = tr(lang === "ar")
  return (
    <Dialog open onOpenChange={(open) => !open && onKeep()}>
      <DialogContent dir={lang === "ar" ? "rtl" : "ltr"}>
        <DialogTitle className="text-base">{t(copy.discardTitle)}</DialogTitle>
        <DialogDescription>{t(copy.discardText)}</DialogDescription>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onKeep}>
            {t(copy.keep)}
          </Button>
          <Button variant="destructive" onClick={onDiscard}>
            {t(copy.discard)}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
