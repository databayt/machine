"use client"

// sales — "config queue", as the Social Queue's: every school waiting to be sent to as a row, in a dialog as wide as the card it
// was opened from. Bare: no header, no footer, no close icon (Escape or a click outside closes it). The list reads in its names' direction. A row turns the same card into that school; Escape brings the list back.
import { useRef, useState } from "react"

import { BlurImg, BlurVideo } from "@/components/atom/blur-media"
import { Dialog } from "@/components/ui/dialog"
import { tr } from "@/components/chat/config"
import { cn } from "@/lib/utils"

import { Muted } from "../support/parts"
import { MorphContent, type Origin } from "../social/morph-content"
import { Chip } from "../social/parts"
import { readsRtl } from "../social/queue-manager-pure"
import { queueCopy } from "./config"
import { slideCopy } from "./config-queue"
import { previewOf, type NextSend } from "./queue-pure"
import { schoolLabel } from "./school"
import { schoolName } from "./school-name"
import { SchoolBody, type SchoolData } from "./school-dialog"

type Props = SchoolData & { sends: NextSend[]; /** The card "config queue" was pressed in: the dialog grows out of it. */ from?: Origin; onClose: () => void }

export function QueueManager({ sends, from, onClose, ...data }: Props) {
  const { isAr, names, owners, waves } = data
  const t = tr(isAr)
  // The school itself, not its id: marking it sent takes it out of the list while its card is still open.
  const [opened, setOpened] = useState<NextSend | null>(null)
  const [closing, setClosing] = useState(false)
  // The list leaves the card while a school is open; it comes back where it was.
  const scrolled = useRef(0)
  const rtl = sends.length ? readsRtl(sends.map((x) => schoolName(names[x.companyId] ?? "", "ar"))) : isAr
  return (
    <Dialog open onOpenChange={(o) => !o && (opened ? setOpened(null) : setClosing(true))}>
      <MorphContent label={t(opened ? slideCopy.school : slideCopy.queue)} closing={closing} onClosed={onClose} from={from} width={opened ? 390 : (from?.width ?? 688)} phone={!!opened && previewOf(waves, opened)?.lane.toLowerCase() === "whatsapp"} contentKey={opened ? opened.companyId : "list"} dir={(opened ? isAr : rtl) ? "rtl" : "ltr"} onEscapeKeyDown={(e) => e.stopPropagation()}>
        {opened ? (
          <SchoolBody {...data} send={opened} onClose={() => setOpened(null)} />
        ) : (
          <>
            <div
              ref={(el) => {
                if (el) el.scrollTop = scrolled.current
              }}
              onScroll={(e) => (scrolled.current = e.currentTarget.scrollTop)}
              className="min-h-0 flex-1 space-y-2 overflow-y-auto px-14 py-5"
            >
              {sends.length === 0 ? (
                <Muted>{t(queueCopy.empty)}</Muted>
              ) : (
                <ul aria-label={t(slideCopy.queue)} className="bg-background divide-border/60 divide-y overflow-hidden rounded-2xl">
                  {sends.map((x) => {
                    const preview = previewOf(waves, x)
                    const { name, detail } = schoolLabel(x, names, owners, t, preview?.lang)
                    const video = preview?.video
                    return (
                      <li key={x.companyId} className="hover:bg-muted/50 flex items-start gap-3 px-0 py-3.5 transition-colors select-none">
                        <button type="button" onClick={() => setOpened(x)} className="flex min-w-0 flex-1 cursor-pointer flex-col gap-1 text-start outline-none focus-visible:ring-2 focus-visible:ring-foreground/30">
                          <span className="line-clamp-2 text-sm leading-snug">
                            <bdi>{name}</bdi>
                          </span>
                          <span className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
                            {detail}
                            {x.approved ? null : <Chip tone="run">{t(queueCopy.waitsApproval)}</Chip>}
                          </span>
                        </button>
                        {video ? (
                          <button type="button" tabIndex={-1} aria-hidden onClick={() => setOpened(x)} className={cn("bg-muted/60 relative grid size-11 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-lg", rtl && "order-first")}>
                            {video.poster ? <BlurImg url={video.poster} className="pointer-events-none size-full object-cover" /> : <BlurVideo url={video.url} controls={false} muted className="pointer-events-none size-full object-cover" />}
                          </button>
                        ) : null}
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </>
        )}
      </MorphContent>
    </Dialog>
  )
}
