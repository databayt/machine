"use client"

// sales — "config queue", as the Social Queue's: every school waiting to be sent to as a row, in a dialog as wide as the card it
// was opened from. Bare: no header, no footer, no close icon (Escape or a click outside closes it); the loop's numbers sit behind
// the "…". The list reads in its names' direction. A row turns the same card into that school; Escape brings the list back.
import { useRef, useState } from "react"
import { EllipsisIcon } from "lucide-react"

import { BlurImg, BlurVideo } from "@/components/atom/blur-media"
import { Dialog } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { tr } from "@/components/chat/config"
import { cn } from "@/lib/utils"

import { Muted } from "../support/parts"
import { MorphContent, type Origin } from "../social/morph-content"
import { Chip } from "../social/parts"
import { readsRtl } from "../social/queue-manager-pure"
import { queueCopy } from "./config"
import { slideCopy } from "./config-queue"
import { LoopNumbers, type LoopFacts } from "./loop-numbers"
import { previewOf, type NextSend } from "./queue-pure"
import { schoolLabel } from "./school"
import { SchoolBody, type SchoolData } from "./school-dialog"

type Props = SchoolData & { sends: NextSend[]; loop: LoopFacts; /** The card "config queue" was pressed in: the dialog grows out of it. */ from?: Origin; onClose: () => void }

export function QueueManager({ sends, loop, from, onClose, ...data }: Props) {
  const { isAr, names, owners, waves } = data
  const t = tr(isAr)
  // The school itself, not its id: marking it sent takes it out of the list while its card is still open.
  const [opened, setOpened] = useState<NextSend | null>(null)
  const [closing, setClosing] = useState(false)
  // The list leaves the card while a school is open; it comes back where it was.
  const scrolled = useRef(0)
  const rtl = sends.length ? readsRtl(sends.map((x) => names[x.companyId] ?? "")) : isAr
  return (
    <Dialog open onOpenChange={(o) => !o && (opened ? setOpened(null) : setClosing(true))}>
      <MorphContent label={t(opened ? slideCopy.school : slideCopy.queue)} closing={closing} onClosed={onClose} from={from} width={opened ? 390 : (from?.width ?? 688)} contentKey={opened ? opened.companyId : "list"} dir={(opened ? isAr : rtl) ? "rtl" : "ltr"} onEscapeKeyDown={(e) => e.stopPropagation()}>
        {opened ? (
          // `onClose` is the body's way out before a formula writes into the chat box: the whole dialog goes, not just the school.
          <SchoolBody {...data} send={opened} onClose={onClose} />
        ) : (
          <>
            <DropdownMenu>
              <DropdownMenuTrigger aria-label={t(slideCopy.loopNumbers)} title={t(slideCopy.loopNumbers)} className="text-muted-foreground hover:text-foreground hover:bg-muted absolute end-3 top-3 z-10 grid size-8 cursor-pointer place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-foreground/30">
                <EllipsisIcon className="size-5" aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align={rtl ? "start" : "end"} className="z-[120] w-64 p-3" onEscapeKeyDown={(e) => e.stopPropagation()}>
                <div dir={isAr ? "rtl" : "ltr"}>
                  <LoopNumbers {...loop} t={t} />
                </div>
              </DropdownMenuContent>
            </DropdownMenu>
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
                    const { name, detail } = schoolLabel(x, names, owners, t)
                    const video = previewOf(waves, x)?.video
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
