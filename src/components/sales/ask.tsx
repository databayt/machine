"use client"

// sales — one yes before anything that changes what goes out or who answers: a small dialog with the sentence and two buttons.
// Every button is type="button": this sits inside the chat box's form, and a button there would otherwise submit it.
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"

import { Pill } from "../support/parts"

export function Ask({ open, title, text, yes, no, onYes, onNo }: { open: boolean; title: string; text: string; yes: string; no: string; onYes: () => void; onNo: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onNo()}>
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="text-muted-foreground mt-1 text-sm">{text}</DialogDescription>
        <div className="mt-4 flex justify-end gap-2">
          <Pill onClick={onNo}>{no}</Pill>
          <Pill variant="default" onClick={onYes}>
            {yes}
          </Pill>
        </div>
      </DialogContent>
    </Dialog>
  )
}
