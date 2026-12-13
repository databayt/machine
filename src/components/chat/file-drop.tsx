"use client"

import { useEffect, useRef, useState, type RefObject } from "react"
import { createPortal } from "react-dom"
import { isTauri } from "@tauri-apps/api/core"
import { getCurrentWebview } from "@tauri-apps/api/webview"
import { FileTextIcon, ImageIcon, TerminalIcon } from "lucide-react"

import { dropCopy } from "./drop-config"

/** The boxes on screen that can take a drop. */
const boxes = new Set<RefObject<HTMLElement | null>>()

/** One box takes a drop: the one with the keyboard, else the first one shown. */
function takes(box: RefObject<HTMLElement | null>): boolean {
  const shown = [...boxes].filter((b) => (b.current?.getClientRects().length ?? 0) > 0)
  return (shown.find((b) => b.current!.contains(document.activeElement)) ?? shown[0]) === box
}

/**
 * Files dragged anywhere over the window: the whole page says so, and dropping adds them to the box. The app's own
 * drag events are used, not the page's, because only they carry the files' paths.
 */
export function FileDrop({ box, isAr, onFiles }: { box: RefObject<HTMLElement | null>; isAr: boolean; onFiles: (paths: string[]) => void }) {
  const [over, setOver] = useState(false)
  const give = useRef(onFiles)
  give.current = onFiles
  useEffect(() => {
    if (!isTauri()) return
    boxes.add(box)
    let gone = false
    let off: (() => void) | undefined
    void getCurrentWebview()
      .onDragDropEvent(({ payload }) => {
        if (payload.type === "enter") return setOver(payload.paths.length > 0 && takes(box))
        if (payload.type === "over") return
        setOver(false)
        if (payload.type === "drop" && payload.paths.length && takes(box)) give.current(payload.paths)
      })
      .then((un) => (gone ? un() : (off = un)))
      .catch(() => {})
    return () => {
      gone = true
      boxes.delete(box)
      off?.()
    }
  }, [box])

  if (!over) return null
  return createPortal(
    <div
      role="status"
      dir={isAr ? "rtl" : "ltr"}
      className="pointer-events-none fixed inset-0 z-[100] flex flex-col items-center justify-center gap-2 bg-background/85 text-center"
    >
      <div aria-hidden className="mb-2 flex items-end">
        <span className="-me-2 flex size-12 -rotate-12 items-center justify-center rounded-xl bg-indigo-300 text-white">
          <TerminalIcon className="size-6" />
        </span>
        <span className="z-10 flex size-14 items-center justify-center rounded-2xl bg-indigo-600 text-white">
          <ImageIcon className="size-8" />
        </span>
        <span className="-ms-2 mb-4 flex size-12 rotate-12 items-center justify-center rounded-xl bg-indigo-400 text-white">
          <FileTextIcon className="size-6" />
        </span>
      </div>
      <p className="text-2xl font-semibold">{isAr ? dropCopy.title.ar : dropCopy.title.en}</p>
      <p className="px-6 text-lg">{isAr ? dropCopy.body.ar : dropCopy.body.en}</p>
    </div>,
    document.body,
  )
}
