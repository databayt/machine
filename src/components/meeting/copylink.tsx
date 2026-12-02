"use client"

// meeting — one icon button that copies the guest link to the clipboard (a check for a moment after).
import { useState } from "react"
import { CheckIcon, LinkIcon } from "lucide-react"

import { Button } from "@/components/ui/button"

import { copy } from "./config"

export function CopyGuestLink({ url, isAr, size = "icon", className }: { url: string; isAr: boolean; size?: "icon" | "icon-lg"; className?: string }) {
  const [done, setDone] = useState(false)
  const label = (isAr ? (done ? copy.guestLinkCopied.ar : copy.copyGuestLink.ar) : done ? copy.guestLinkCopied.en : copy.copyGuestLink.en)
  return (
    <Button
      type="button"
      size={size}
      variant="ghost"
      className={className}
      aria-label={label}
      title={label}
      onClick={() => {
        void navigator.clipboard?.writeText(url).then(() => {
          setDone(true)
          setTimeout(() => setDone(false), 1500)
        })
      }}
    >
      {done ? <CheckIcon strokeWidth={1.75} /> : <LinkIcon strokeWidth={1.75} />}
    </Button>
  )
}
