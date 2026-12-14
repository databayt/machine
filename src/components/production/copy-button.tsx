"use client"

import { useEffect, useRef, useState } from "react"
import { CheckIcon, CopyIcon } from "lucide-react"

/** A small icon button that puts a command on the clipboard. It only copies: nothing here runs a command. */
export function CopyButton({ text, label, done }: { text: string; label: string; done: string }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), [])
  const Icon = copied ? CheckIcon : CopyIcon
  return (
    <button
      type="button"
      aria-label={copied ? done : label}
      title={copied ? done : label}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true)
          if (timer.current) clearTimeout(timer.current)
          timer.current = setTimeout(() => setCopied(false), 1500)
        }, () => {})
      }}
      className="flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors duration-150 hover:bg-foreground/[0.06] hover:text-foreground"
    >
      <Icon aria-hidden className="size-3.5" />
    </button>
  )
}
