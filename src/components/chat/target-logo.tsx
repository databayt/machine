"use client"

import { cn } from "@/lib/utils"

/**
 * The maker's mark, as the plugins list draws it: the original, with a white backing only in dark mode, where the black
 * marks (OpenAI, opencode) would vanish. `src` is a `/logos/...` path; none draws nothing.
 */
export function TargetLogo({ src, className }: { src: string | null | undefined; className?: string }) {
  if (!src) return null
  return (
    <span aria-hidden className={cn("flex size-5 shrink-0 items-center justify-center rounded-md p-0.5 dark:bg-white", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- static export, no image optimizer */}
      <img src={src} alt="" className="size-full object-contain" />
    </span>
  )
}
