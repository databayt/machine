"use client"

// homes — Image > Homes: one line of numbers, the last homes tried, and one home's photos in a glass dialog.
import { useEffect, useState } from "react"
import { ArrowUp } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"

import { thumbOf } from "../production/actions"
import { type T, Muted, Pill } from "../support/parts"
import { copy } from "./config"
import { Ask, type Doing } from "./parts"
import { picturesOf } from "./pure"
import type { Home, Photos } from "./types"

/** A home's pictures as image sources: the live URLs, else the local board read through Rust. */
function usePictures(home: Home): string[] {
  const { urls, board } = picturesOf(home)
  const [local, setLocal] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    setLocal(null)
    if (board) void thumbOf(board).then((d) => live && setLocal(d))
    return () => {
      live = false
    }
  }, [board])
  return urls.length ? urls : local ? [local] : []
}

export function PhotosView({ photos, isAr, t, busy, doing }: { photos: Photos; isAr: boolean; t: T; busy: boolean; doing: Doing }) {
  const [open, setOpen] = useState<string | null>(null)
  const home = photos.homes.find((h) => h.code === open)
  return (
    <div className="flex flex-col gap-2 font-sans">
      <div className="flex items-center gap-3">
        <span className="text-muted-foreground min-w-0 flex-1 text-xs tabular-nums">
          {photos.live} {t(copy.withPhotos)} · {photos.waiting} {t(copy.waiting)}
          {photos.running ? ` · ${t(copy.running)}` : ""}
        </span>
        <Button type="button" size="icon" className="size-8 rounded-full" disabled={busy || photos.running} aria-label={t(copy.nextBatch)} title={t(copy.nextBatch)} onClick={() => doing("batch")}>
          <ArrowUp className="size-4" />
        </Button>
      </div>
      <ul className="divide-foreground/10 flex flex-col divide-y">
        {photos.homes.map((h) => (
          <Row key={h.code} home={h} t={t} onOpen={() => setOpen(h.code)} />
        ))}
      </ul>
      {home ? <HomeDialog key={home.code} home={home} isAr={isAr} t={t} busy={busy || photos.running} doing={doing} onClose={() => setOpen(null)} /> : null}
    </div>
  )
}

function Row({ home, t, onOpen }: { home: Home; t: T; onOpen: () => void }) {
  const [cover] = usePictures(home)
  return (
    <li>
      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onOpen} className="hover:bg-foreground/[0.04] flex w-full min-w-0 items-center gap-3 py-1.5 text-start transition-colors duration-150">
        {cover ? <img src={cover} alt="" loading="lazy" className="size-9 shrink-0 rounded-md object-cover" /> : <span className="bg-muted size-9 shrink-0 rounded-md" />}
        <span className="text-muted-foreground shrink-0 text-xs tabular-nums" dir="ltr">
          {home.code}
        </span>
        <span dir="auto" className="min-w-0 flex-1 truncate text-sm">
          {home.why ?? home.title ?? home.state}
        </span>
        {home.photos !== null ? (
          <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
            {home.photos} {t(copy.photos)}
          </span>
        ) : null}
      </button>
    </li>
  )
}

function HomeDialog({ home, isAr, t, busy, doing, onClose }: { home: Home; isAr: boolean; t: T; busy: boolean; doing: Doing; onClose: () => void }) {
  const pictures = usePictures(home)
  const [asking, setAsking] = useState(false)
  const start = (verb: "make" | "undo") => {
    doing(verb, home.code)
    onClose()
  }
  return (
    <>
      <Dialog open onOpenChange={(o) => !o && onClose()}>
        <DialogContent dir={isAr ? "rtl" : "ltr"} overlayClassName="glass-overlay bg-transparent" className="glass bg-transparent flex max-h-[80vh] flex-col gap-3 sm:max-w-lg" aria-describedby={undefined}>
          <DialogTitle dir="auto" className="truncate text-sm">
            {home.code} · {home.title ?? home.why ?? home.state}
          </DialogTitle>
          {pictures.length ? (
            <div className={pictures.length > 1 ? "grid min-h-0 grid-cols-2 gap-2 overflow-auto" : "min-h-0 overflow-auto"}>
              {pictures.map((src) => (
                <img key={src} src={src} alt="" loading="lazy" className="w-full rounded-xl object-cover" />
              ))}
            </div>
          ) : (
            <Muted>{t(copy.noPhotos)}</Muted>
          )}
          <div className="flex justify-end gap-2">
            {home.state === "live" ? (
              <Pill disabled={busy} onClick={() => setAsking(true)}>
                {t(copy.undo)}
              </Pill>
            ) : null}
            <Pill variant="default" disabled={busy} onClick={() => start("make")}>
              {t(copy.makeAgain)}
            </Pill>
          </div>
        </DialogContent>
      </Dialog>
      <Ask question={asking ? t(copy.undoAsk) : null} isAr={isAr} t={t} onYes={() => start("undo")} onClose={() => setAsking(false)} />
    </>
  )
}
