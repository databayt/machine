"use client"

// space — the open menu's work area in an own space: the areas and their ready requests, in place of databayt's issues.
import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"

import type { Locale } from "@/components/local/config"
import { tr } from "../chat/config"
import { useDepartment } from "../menu/use-department"
import { loadSpace } from "./actions"
import { copy } from "./config"
import type { Space } from "./types"

export function SpaceHome({ lang, active, onNavigate }: { lang: Locale; active: boolean; onNavigate: () => void }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const router = useRouter()
  const { choose } = useDepartment()
  const [space, setSpace] = useState<Space | null>(null)

  useEffect(() => {
    if (active) loadSpace().then(setSpace, () => setSpace(null))
  }, [active])

  /** The request goes into the box of a chat in its area; the person sends it. */
  const start = async (area: string, text: string) => {
    await choose(area).catch(() => false)
    onNavigate()
    router.push(`/${lang}/?prompt=${encodeURIComponent(text)}`)
  }

  return (
    <div className="flex min-w-0 flex-col gap-8">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {space?.areas.map((a) => (
          <section key={a.id} className="flex min-w-0 flex-col gap-3 rounded-2xl bg-background p-5">
            <h2 dir="auto" className="truncate text-lg font-semibold">{a.name}</h2>
            {a.starters.length === 0 && <p className="text-sm text-muted-foreground">{t(copy.homeEmpty)}</p>}
            {a.starters.map((s) => (
              <button key={s} type="button" dir="auto" onClick={() => void start(a.id, s)} className="text-start text-sm text-muted-foreground transition-colors hover:text-foreground">
                {s}
              </button>
            ))}
          </section>
        ))}
      </div>
      <Link href={`/${lang}/space/`} onClick={onNavigate} className="self-start text-sm text-muted-foreground underline-offset-4 hover:underline">
        {t(copy.edit)}
      </Link>
    </div>
  )
}
