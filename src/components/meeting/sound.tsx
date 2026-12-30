"use client"

// meeting — a browser may hold back sound until the person clicks something, and someone who joined with the microphone off
// has not. While it does, one button lets the others be heard.
import { useEffect, useState } from "react"
import { Volume2Icon } from "lucide-react"
import type { Room } from "livekit-client"

import { Button } from "@/components/ui/button"

export function SoundButton({ room, label }: { room: Room; label: string }) {
  const [held, setHeld] = useState(false)
  useEffect(() => {
    const read = () => setHeld(!room.canPlaybackAudio)
    read()
    // The event's name as text: the library's enum is only loaded in the browser.
    const on = room.on.bind(room) as unknown as (e: string, f: () => void) => void
    const off = room.off.bind(room) as unknown as (e: string, f: () => void) => void
    on("audioPlaybackChanged", read)
    return () => off("audioPlaybackChanged", read)
  }, [room])
  if (!held) return null
  return (
    <div className="absolute inset-x-0 bottom-24 z-20 flex justify-center">
      <Button type="button" className="rounded-full bg-white text-neutral-900 hover:bg-white/90" onClick={() => void room.startAudio().catch(() => undefined)}>
        <Volume2Icon aria-hidden />
        {label}
      </Button>
    </div>
  )
}
