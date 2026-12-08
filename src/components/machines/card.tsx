"use client"

import Link from "next/link"
import { ChevronRight } from "lucide-react"

import { cn } from "@/lib/utils"
import { Switch } from "@/components/ui/switch"

import type { Copy } from "../chat/config"
import type { MachineStatus } from "../network/types"
import { Logo } from "../plugins/card"
import { DEPARTMENTS } from "../plugins/registry"
import { copy } from "./config"
import { adoption, resourcesLine } from "./format"

type T = (c: Copy) => string

export function OnlineDot({ online, t }: { online: boolean; t: T }) {
  return (
    <span className="inline-flex items-center gap-1.5" title={t(online ? copy.online : copy.offline)}>
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", online ? "bg-emerald-500" : "bg-muted-foreground/40")} />
      <span className="sr-only">{t(online ? copy.online : copy.offline)}</span>
    </span>
  )
}

const OS: Record<string, string> = { macos: "macOS", darwin: "macOS", windows: "Windows", linux: "Linux" }

/** The OS's own mark for a machine; an unknown OS falls back to the lettered tile. */
const OS_LOGO: Record<string, string> = { macos: "/logos/apple.svg", darwin: "/logos/apple.svg", windows: "/logos/windows.svg", linux: "/logos/linux.svg" }
export const osLogo = (os: string): string | undefined => OS_LOGO[os.toLowerCase()]

/** "macOS · Tech, Video" */
export function osAndDepartments(m: MachineStatus, t: T): string {
  const depts = m.departments.map((d) => {
    const x = DEPARTMENTS.find((y) => y.name === d)
    return x ? t(x.title) : d
  })
  return [OS[m.os.toLowerCase()] ?? m.os, depts.join(", ")].filter(Boolean).join(" · ")
}

/**
 * One machine as a registry row, after shadcn's registry directory: the mark, `@login` with its
 * online dot, then the name, OS and departments, then the resources. The whole row opens the detail;
 * the switch (this machine only) sits above that layer.
 */
export function MachineCard({
  m, lang, t, self, sharing, onShare, showAdoption = false,
}: {
  m: MachineStatus
  lang: string
  t: T
  self: boolean
  sharing: boolean
  onShare?: (on: boolean) => void
  /** The engine profile only: one line of 7-day adoption under the resources. */
  showAdoption?: boolean
}) {
  const isAr = lang === "ar"
  const used = showAdoption ? adoption(m, isAr) : null
  return (
    <li className="hover:bg-muted/50 relative flex min-w-0 items-center gap-4 px-4 py-3.5 transition-colors">
      <Logo c={{ id: m.login, name: m.name, logo: osLogo(m.os), blurb: copy.title }} />
      <Link
        href={`/${lang}/registry/?item=${encodeURIComponent(m.login)}`}
        className="flex min-w-0 flex-1 flex-col gap-0.5 outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
      >
        <span className="flex min-w-0 items-center gap-2 font-medium">
          <bdi dir="ltr" className="truncate">@{m.login}</bdi>
          <OnlineDot online={m.online} t={t} />
          {self && <span className="bg-muted text-muted-foreground rounded-full px-2 py-0.5 text-xs font-normal">{t(copy.thisMachine)}</span>}
        </span>
        <span className="text-muted-foreground truncate text-sm">
          <bdi>{m.name}</bdi> · {osAndDepartments(m, t)}
        </span>
        <span className="text-muted-foreground truncate text-xs">{resourcesLine(m, Date.now(), isAr, t(copy.lastSeen), self)}</span>
        {used && <span className="text-muted-foreground truncate text-xs">{used}</span>}
      </Link>
      {self && onShare ? (
        <span className="relative z-10 flex shrink-0 items-center" title={t(copy.shareTitle)}>
          <Switch checked={sharing} onCheckedChange={onShare} aria-label={t(copy.shareTitle)} />
        </span>
      ) : (
        <ChevronRight aria-hidden className="text-muted-foreground size-4 shrink-0 rtl:rotate-180" />
      )}
    </li>
  )
}

/** The registry's one list: a single rounded panel, a hairline between rows. */
export function RegistryList({ children }: { children: React.ReactNode }) {
  return <ul className="bg-background divide-border/60 divide-y overflow-hidden rounded-2xl">{children}</ul>
}
