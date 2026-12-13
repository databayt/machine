"use client"

// social — the small pieces of the Facebook-style Edit post panel: its header, the drawn-only chips, the media with its buttons, the footer.
// Measured from the iPhone screenshots at 1x (390 px wide); the panel is light whatever the app theme is.
import { GlobeIcon, ImagePlusIcon, MapPinIcon, Trash2Icon, UserRoundPlusIcon, VideoIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { tr } from "@/components/chat/config"

import { copy } from "./config"
import { isVideoUrl } from "./pure"

const GREY = "bg-[#E2E5E9]"

/** Facebook's feeling glyph: a solid disc with a white face (a filled lucide Smile loses its features at 16 px). */
function FeelingIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} aria-hidden>
      <circle cx="8" cy="8" r="8" fill="currentColor" />
      <circle cx="5.4" cy="6.2" r="1.2" fill="#fff" />
      <circle cx="10.6" cy="6.2" r="1.2" fill="#fff" />
      <path d="M4.6 9.4a3.6 3.6 0 0 0 6.8 0" fill="none" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  )
}

/** The bar: the title centred, a hairline under it; the buttons sit on the start and end sides. */
export function PanelHeader({ title, start, end }: { title: string; start?: React.ReactNode; end?: React.ReactNode }) {
  return (
    <header className="relative flex h-[53px] shrink-0 items-center justify-between border-b border-[#E6E6E6] px-4">
      <h2 className="pointer-events-none absolute inset-x-0 text-center text-[17px] font-semibold">{title}</h2>
      {start ?? <span />}
      {end ?? <span />}
    </header>
  )
}

/** The three dots: drawn only. */
export function Dots() {
  return (
    <span aria-hidden className="flex items-center gap-[3px]">
      {[0, 1, 2].map((i) => (
        <i key={i} className="size-1 rounded-full bg-current" />
      ))}
    </span>
  )
}

/** The row of outlined pills (People, Location, Feeling/activity): drawn only; the row still scrolls sideways. */
export function Chips({ isAr }: { isAr: boolean }) {
  const t = tr(isAr)
  const items = [
    { icon: UserRoundPlusIcon, label: copy.people },
    { icon: MapPinIcon, label: copy.location },
    { icon: FeelingIcon, label: copy.feeling, face: true },
  ]
  return (
    <div aria-hidden className="no-scrollbar flex gap-2 overflow-x-auto px-3">
      {items.map(({ icon: Icon, label, face }) => (
        <span key={label.en} className="flex h-8 shrink-0 items-center gap-2 rounded-full border border-[#E2E5E9] px-3 text-[13px] font-semibold whitespace-nowrap">
          {face ? <Icon className="size-4" /> : <Icon className="size-4 fill-current" />}
          {t(label)}
        </span>
      ))}
    </div>
  )
}

const overlay = "absolute top-3 flex h-9 items-center justify-center bg-black/55 text-white"

/** One piece of media, full width: "Add media" on the first, the trash on each, a camera when it is a video. */
export function MediaItem({ url, first, library, onLibrary, onDrop, isAr }: { url: string; first: boolean; library: boolean; onLibrary: () => void; onDrop: () => void; isAr: boolean }) {
  const t = tr(isAr)
  const video = isVideoUrl(url)
  return (
    <li className="relative bg-black/5">
      {video ? (
        // the first frame only: no controls, so the buttons on top stay reachable
        <video src={`${url}#t=0.1`} muted playsInline preload="metadata" className="pointer-events-none block h-auto w-full" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- CDN url in a static export
        <img src={url} alt="" className="block h-auto w-full" />
      )}
      {first ? (
        <button type="button" aria-pressed={library} onClick={onLibrary} className={cn(overlay, "start-3 cursor-pointer gap-[9px] rounded-[10px] px-3 text-[15px] font-semibold")}>
          <ImagePlusIcon className="size-4" aria-hidden />
          {t(copy.addMediaFb)}
        </button>
      ) : null}
      <button type="button" onClick={onDrop} aria-label={t(copy.removeMedia)} title={t(copy.removeMedia)} className={cn(overlay, "end-3 w-9 cursor-pointer rounded-full")}>
        <Trash2Icon className="size-5" strokeWidth={1.5} aria-hidden />
      </button>
      {video ? <VideoIcon aria-hidden className="absolute start-[18px] bottom-[18px] size-4 fill-white text-white" /> : null}
    </li>
  )
}

/** The footer: the audience pill (drawn only: our posts go to public Pages) and Save. */
export function PanelFooter({ dirty, busy, onSave, isAr }: { dirty: boolean; busy: boolean; onSave: () => void; isAr: boolean }) {
  const t = tr(isAr)
  const on = dirty && !busy
  return (
    <footer className="flex shrink-0 items-center justify-between border-t border-[#F3F3F3] p-3">
      <span aria-hidden className={cn("flex h-8 items-center gap-2 rounded-full ps-2 pe-3 text-[13px] font-semibold", GREY)}>
        <GlobeIcon className="size-4" />
        {t(copy.audiencePublic)}
      </span>
      <button type="button" disabled={!on} onClick={onSave} className={cn("h-10 min-w-[86px] rounded-[10px] px-4 text-[16px] font-semibold", on ? "cursor-pointer bg-[#0866FF] text-white" : cn("cursor-default text-[#B0B3B7]", GREY))}>
        {t(copy.saveWord)}
      </button>
    </footer>
  )
}
