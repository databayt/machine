"use client"

// sales — the message's editor in a wide window: the whole window is the text, in the app's own dress (a narrow window keeps
// the phone's editor, wa-edit.tsx). A dialog of its own, so it leaves the scaled phone and keeps the focus.
import { useRef } from "react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { tr } from "@/components/chat/config"

import { slideCopy } from "./config-queue"

export type SaveAlert = { text: string; done: boolean; /** Saved, but these approved lists kept the old words. */ kept?: string[] }

type Props = { isAr: boolean; name: string; text: string; busy: boolean; alert: SaveAlert | null; onText: (text: string) => void; onSave: () => void; onDismiss: () => void; onClose: () => void }

export function WaEditDesktop({ isAr, name, text, busy, alert, onText, onSave, onDismiss, onClose }: Props) {
  const t = tr(isAr)
  const field = useRef<HTMLTextAreaElement>(null)
  return (
    <Dialog open>
      <DialogContent
        dir={isAr ? "rtl" : "ltr"}
        overlayClassName="bg-background"
        className="flex h-dvh w-screen max-w-none flex-col gap-0 rounded-none border-0 p-0 shadow-none sm:max-w-none data-[state=open]:zoom-in-100"
        // The cursor waits at the end, as on the phone.
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          const el = field.current
          if (!el) return
          el.focus()
          el.setSelectionRange(el.value.length, el.value.length)
          el.scrollTop = el.scrollHeight
        }}
      >
        <header className="border-border/60 flex items-center gap-3 border-b px-4 py-3">
          <Button variant="ghost" size="sm" onClick={onClose}>
            {t(slideCopy.cancel)}
          </Button>
          <div className="flex min-w-0 flex-1 flex-col text-center">
            <DialogTitle className="text-sm">{t(slideCopy.editMessage)}</DialogTitle>
            <DialogDescription className="truncate text-xs">
              <bdi>{name}</bdi>
            </DialogDescription>
          </div>
          <Button size="sm" onClick={onSave} disabled={busy || !text.trim()}>
            {t(slideCopy.save)}
          </Button>
        </header>
        <textarea
          ref={field}
          dir="auto"
          value={text}
          maxLength={4000}
          aria-label={t(slideCopy.editMessage)}
          onChange={(e) => onText(e.target.value)}
          // Inside the chat box's React tree: no key of the editor's may reach it.
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) onSave()
          }}
          // The side padding keeps the lines a readable length while the scrollbar stays at the window's edge.
          className="min-h-0 w-full flex-1 resize-none bg-transparent px-[max(1.5rem,calc((100%-42rem)/2))] py-8 text-lg leading-8 outline-none"
        />
        {alert ? (
          <div role="alert" className="border-border/60 flex items-center justify-center gap-3 border-t px-4 py-3">
            <p dir="auto" className="text-sm">
              {alert.kept ? `${t(slideCopy.kept)}: ${alert.kept.join(", ")}` : alert.text}
            </p>
            <Button variant="outline" size="sm" onClick={alert.done ? onClose : onDismiss}>
              {t(slideCopy.ok)}
            </Button>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
