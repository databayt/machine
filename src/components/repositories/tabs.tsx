import Link from "next/link"

import type { Locale } from "@/components/local/config"
import { cn } from "@/lib/utils"

import { TABS, tabName, tr, type Tab } from "./config"

/** Databayt, References, Books: three quiet words on Back's line. The open one is in the address, so Back works. */
export function TabRow({ lang, tab }: { lang: Locale; tab: Tab }) {
  const t = tr(lang === "ar")
  return (
    <nav className="flex items-center gap-3 text-xs">
      {TABS.map((id) => (
        <Link
          key={id}
          href={`/${lang}/repositories/${id === "repos" ? "" : `?tab=${id}`}`}
          aria-current={tab === id ? "page" : undefined}
          className={cn("transition-colors hover:text-foreground", tab === id ? "font-medium text-foreground" : "text-muted-foreground")}
        >
          {t(tabName[id])}
        </Link>
      ))}
    </nav>
  )
}
