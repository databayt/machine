"use client"

// A page that only works inside the app and reads its data from Rust. One place for the four states every such
// page has: its outline while it loads, the way into the app in a plain browser, what went wrong, and the data.
import { Muted } from "@/components/atom/state"
import type { Locale } from "@/components/local/config"

import { OpenInMachine } from "../shell/content"
import { PageShell } from "../shell/page"

export function AppScreen<D>({
  lang,
  title,
  className,
  inApp,
  data,
  error,
  loading,
  children,
}: {
  lang: Locale
  /** The screen's accessible name; never drawn. */
  title: string
  className?: string
  /** From `useInMachine`: null until it is known. */
  inApp: boolean | null
  /** Null until the first answer. */
  data: D | null
  /** Why there is nothing to show; null while loading and when there is data. */
  error: string | null
  /** The outline of the screen, without the shell: the same shape as the content. */
  loading: React.ReactNode
  children: (data: D) => React.ReactNode
}) {
  const body = inApp === false ? <OpenInMachine lang={lang} /> : error !== null ? <Muted>{error}</Muted> : data === null ? loading : children(data)
  return (
    <PageShell title={title} className={className}>
      {body}
    </PageShell>
  )
}
