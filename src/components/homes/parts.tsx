"use client"

// homes — what the three views share: the glass yes-or-no asked before something that cannot be taken back.
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"

import { type T, Pill } from "../support/parts"
import { copy } from "./config"

export type Doing = (verb: "make" | "batch" | "undo" | "post" | "run" | "pause" | "resume", target?: string) => void

export function Ask({ question, isAr, t, onYes, onClose }: { question: string | null; isAr: boolean; t: T; onYes: () => void; onClose: () => void }) {
  return (
    <Dialog open={question !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir={isAr ? "rtl" : "ltr"} overlayClassName="glass-overlay bg-transparent" className="glass bg-transparent flex flex-col gap-4 sm:max-w-xs" aria-describedby={undefined}>
        <DialogTitle className="text-sm font-normal">{question}</DialogTitle>
        <div className="flex justify-end gap-2">
          <Pill variant="ghost" onClick={onClose}>
            {t(copy.no)}
          </Pill>
          <Pill variant="default" onClick={onYes}>
            {t(copy.yes)}
          </Pill>
        </div>
      </DialogContent>
    </Dialog>
  )
}
